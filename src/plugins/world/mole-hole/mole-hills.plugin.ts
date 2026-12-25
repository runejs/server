import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { brightnessOf } from '@plugins/items/light-sources';

/**
 * Into the Giant Mole's hole and out again. A spade dug on one of the six mole hills of Falador Park (12202, on the 435's
 * map) drops the player into the tunnels a tick later, with the line and the rumble of a roof coming down: recorded twice
 * (rsprox 1638), where a dig from the tile beside the hill did nothing. The way out is the rope at the south end, up the
 * well south of the White Knights' Castle (the wiki's Mole Hole).
 *
 * The hills had no option to look inside until 25 June 2015 (the same page), and none in the 435 cache.
 *
 * "To get into the Lair, you will require a spade, light source and tinderbox" (Jagex's Knowledge Base, article 2749). The tinderbox is
 * advice: nobody is asked for it. UNVERIFIED (CW-85): the line to one without a light, 2009scape's; a recording, or a film before
 * 2008, of one refused would settle it.
 */
const HILLS = [
    [2984, 3387],
    [2987, 3387],
    [2989, 3378],
    [2996, 3377],
    [2999, 3375],
    [3005, 3376],
].map(([x, y]) => new Position(x, y));
const TUNNELS = new Position(1752, 5237);
const DIG = 830;
const DIG_SOUND = 1470;
const ROOF_FALLS_SOUND = 1384;

const ROPE = 'rs:object/12230';
/**
 * UNVERIFIED (CB-16): the climb, a tick of 828, and the tile it ends on beside the well are 2009scape's. A recording or a
 * 2006-07 video of someone climbing out would settle them.
 */
const CLIMB = 828;
const CLIMB_TICKS = 1;
const BY_THE_WELL = new Position(2985, 3316);

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const digWithSpade: itemInteractionActionHandler = ({ player }) => {
    if (!HILLS.some(hill => hill.equals(player.position))) {
        return PASS;
    }
    if (player.delayManager.isDelayed()) {
        return;
    }
    if (brightnessOf(player) === 0) {
        player.sendMessage("It's going to be dark down there, I should bring a light source.");
        return;
    }
    player.playAnimation(DIG);
    player.playSound(DIG_SOUND);
    player.walkingQueue.clear();
    player.delayManager.applyDelay(2).catch(() => undefined);
    void schedule(1).then(() => {
        if (isOnline(player) && player.lock.mayStandOn(TUNNELS)) {
            player.teleport(TUNNELS.copy());
            player.sendMessage('You seem to have dropped down into a network of mole tunnels.');
            player.playSound(ROOF_FALLS_SOUND);
        }
    });
};

const climbOut: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(CLIMB);
    try {
        await player.delayManager.applyDelay(CLIMB_TICKS);
    } catch {
        return;
    }
    player.teleport(BY_THE_WELL.copy());
};

const plugin: ContentPlugin = {
    pluginId: 'rs:mole_hills',
    hooks: [
        // Ahead of the barrows' dig, to which it passes every dig that is not on a hill
        {
            type: 'item_interaction',
            itemIds: 'rs:spade',
            widgets: widgets.inventory,
            options: 'dig',
            priority: 1,
            mayPass: true,
            handler: digWithSpade,
        },
        { type: 'object_interaction', objectIds: ROPE, options: 'climb', walkTo: true, handler: climbOut },
    ],
};

export default plugin;
