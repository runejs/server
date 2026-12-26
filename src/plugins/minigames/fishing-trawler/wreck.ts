import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import type { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { logger } from '@runejs/common';
import { ASHORE, Murphy, isByTheWreck } from './places';

/**
 * The wreck, and those who swim about it: "you will sink and end up swimming around the sunken wreck that has caught the attention of some sharks! To get out you will
 * need to click on a floating barrel, this will safely take you slightly south of Port Sarim" (Jagex's manual, article 1980).
 *
 * UNVERIFIED (MF-175): that the way ashore hurts, for two, and that any of the barrels does: Lost City's (trawler_sink.rs2); in Old School one of the three does. It
 * never kills here, as Jagex calls the game safe. A film of somebody who climbs on one would settle both (sl6i7lK_re0, 3 September 2006, is of a ship sunk).
 */
const SWIMS = scriptedStance(773, 772);
const HURT = 2;
const SAYS_AGAIN = { least: 9, most: 21 };

/** Those in the water, each with what ends their listening for a log out. */
const swimmers = new Map<Player, () => void>();

/** In parts, where he says one after the other. UNVERIFIED (MF-173): Murphy's words in the water, which are Lost City's alone. */
const MURPHY_SAYS: string[][] = [
    ["You'll need all your strength!", 'To make it back to shore.'],
    ['No fishies for you today!'],
    ["Arrrgh! we've sunk!"],
    ['Keep your head above water shipmate.'],
    ["You'll be joining Davey Jones!"],
];
let murphyCalls = false;
const murphyCallsOut = async (): Promise<void> => {
    if (murphyCalls) {
        return;
    }
    murphyCalls = true;
    try {
        await activeWorld.ticks(1);
        while (swimmers.size > 0) {
            const murphy = activeWorld.npcList.find(npc => npc?.exists && npc.key === Murphy.wrecked);
            for (const line of MURPHY_SAYS[randomBetween(0, MURPHY_SAYS.length - 1)]) {
                murphy?.say(line);
                await activeWorld.ticks(2);
            }
            await activeWorld.ticks(randomBetween(SAYS_AGAIN.least, SAYS_AGAIN.most));
        }
    } finally {
        murphyCalls = false;
    }
};

const isDry = (player: Player): void => {
    const offLogout = swimmers.get(player);
    if (offLogout) {
        offLogout();
        swimmers.delete(player);
        player.awayFrom = null;
        player.walkingQueue.speed = null;
        player.overrideStance(null);
    }
};
/** One who logs out is saved only after this, and it is still their `awayFrom` that says where. */
const logsOut = (player: Player): void => void swimmers.delete(player);

/** Out of the water by some other way than a barrel, too: a teleport. */
const watch = async (player: Player): Promise<void> => {
    while (swimmers.has(player)) {
        await activeWorld.ticks(1);
        if (!isByTheWreck(player)) {
            isDry(player);
        }
    }
};

export const swims = (player: Player, where: Position): void => {
    player.walkingQueue.clear();
    player.teleport(where);
    player.overrideStance(SWIMS);
    // Nobody runs in it, whatever their setting (trawler_sink.rs2: "disable running")
    player.walkingQueue.speed = 'walk';
    player.awayFrom = ASHORE.copy();
    swimmers.set(
        player,
        player.onLogout(() => logsOut(player)),
    );
    const failed = (error: unknown): void => logger.error(error);
    void watch(player).catch(failed);
    void murphyCallsOut().catch(failed);
};

export const climbOnBarrel: objectInteractionActionHandler = async ({ player }) => {
    const read = await dialogue([player], [text => 'You climb onto the floating barrel and begin to kick your way to the\nshore.']);
    if (!read || !isByTheWreck(player)) {
        return;
    }
    isDry(player);
    player.teleport(ASHORE.copy());
    player.sendMessage('You make it to the shore tired and weary.');
    const damage = Math.min(HURT, hitpointsOf(player) - 1);
    if (damage > 0) {
        dealDamage(player, { damage });
    }
};
