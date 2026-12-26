import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { homeOf } from './home';
import { piecesOf } from './rooms';

/** What a fireplace is for, in whichever room: a fire to light. */
const FIREPLACES = piecesOf('parlour', 'fireplace').flatMap(({ objects }) => objects);
const LOGS = 'rs:logs';
const TINDERBOX = 'rs:tinderbox';
/** poh_fireplace_light */
const LIGHT = 3658;
/**
 * "If you acquire some logs and tinderbox, use the logs with the fire, you will light the fireplace. The fire lasts for a nice amount of time before it
 * goes out, and you will be given a small amount of Firemaking experience" (Jagex's manual, article 2558, 28 August 2006).
 *
 * UNVERIFIED (MF-120): the 80 experience is OSRS's and 2009scape's; how long it burns, how long it takes to light, and what is said, 2009scape's. A
 * film of 2006-07 of one lit would settle them.
 */
const LIGHT_XP = 80;
const LIGHT_TICKS = 2;
const BURN_TICKS = 1000;

const isThere = (player: Player, object: LandscapeObject): boolean =>
    player.instance
        .getTileModifications(new Position(object.x, object.y, object.level))
        .mods.spawnedObjects.some(({ objectId }) => objectId === object.objectId);

const lightFire = async ({ player, object }: Pick<ObjectInteractionAction, 'player' | 'object'>): Promise<void> => {
    if (!homeOf(player) || player.delayManager.isDelayed()) {
        return;
    }
    if (!player.inventory.has(gameId(LOGS)) || !player.inventory.has(gameId(TINDERBOX))) {
        player.sendMessage('You need some logs and a tinderbox in order to light the fireplace.');
        return;
    }
    const { instance } = player;
    player.playAnimation(LIGHT);
    try {
        await player.delayManager.scriptDelay(LIGHT_TICKS - 1);
    } catch {
        return;
    }
    if (player.instance !== instance || !isThere(player, object) || !player.inventory.has(gameId(LOGS))) {
        return;
    }
    player.removeFirstItem(gameId(LOGS));
    player.skills.addExp('firemaking', LIGHT_XP);
    player.sendMessage('You light the fireplace.');
    const burning = { ...object, objectId: object.objectId + 1 };
    instance.despawnGameObject(object);
    instance.spawnGameObject(burning);
    await schedule(BURN_TICKS);
    // Gone with everything else if the house was put together anew meanwhile, or everybody has left it
    const { mods } = instance.getTileModifications(new Position(object.x, object.y, object.level));
    if (mods.spawnedObjects.includes(burning)) {
        instance.despawnGameObject(burning);
        instance.spawnGameObject(object);
    }
};

const useOnFireplace: itemOnObjectActionHandler = ({ player, object }) => lightFire({ player, object });

export default {
    pluginId: 'rs:house_fires',
    hooks: [
        { type: 'object_interaction', objectIds: FIREPLACES, options: 'light', walkTo: true, handler: lightFire },
        { type: 'item_on_object', objectIds: FIREPLACES, itemIds: [LOGS, TINDERBOX], walkTo: true, handler: useOnFireplace },
    ],
} satisfies ContentPlugin;
