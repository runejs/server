import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { showStage } from '@plugins/objects/staged-object';
import { onObstacle, tick, walkOverTo } from '@plugins/skills/agility/obstacles';
import { PICKAXES, bestPickaxe } from '@plugins/skills/mining/pickaxes';

/**
 * The rock slide on White Wolf Mountain, which shuts off the ladders to the Ice Queen's lair: dug through in three swings, and it falls in
 * again behind whoever has gone past. Recorded whole three times from the west (OSRS 3278, t4695 to t4704, t4786 to t4795 and t4854 to
 * t4863). What it asks for, the words for that and the way out are Lost City 377's white_wolf_mountain.rs2.
 */
const ROCKS = 'rs:object/2634';
const MINING = 50;
/** rockslide2, rockslide4, and nothing to be seen but still in the way (inviswall_no_blockrange). */
const STAGES = [472, 474, 2639];
/**
 * UNVERIFIED (CW-119): Lost City has this once, with the one swing it shows; that it comes with each of the three is ours. OSRS has the sounds
 * of mining in its animations, so no recording of today can tell. A film of 2005 to 2007 with its sound would settle it.
 */
const SWING_SOUND = 'rs:sound/mine_quick';
const BETWEEN_SWINGS = 2;
/** The last stage, from the tick after the third swing until the rocks lie there again. */
const GONE_TICKS = 4;
/** On either side of it, where one ends up, and how far one goes straight through from there. */
const WEST = { outside: { x: 2837, y: 3518 }, through: { x: 2839, y: 3518 } };
const EAST = { outside: { x: 2840, y: 3517 }, through: { x: 2838, y: 3517 } };

const mine = async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    const pickaxe = bestPickaxe(player);
    if (!pickaxe) {
        await dialogue(
            [player],
            [text => 'You need a pickaxe to clear the rockslide. You do not have one that you have the Mining level to use.'],
        );
        return;
    }
    if (player.skills.getLevel('mining') < MINING) {
        player.sendMessage(`You need a Mining level of ${MINING} to clear the rockslide.`);
        return;
    }
    const { instance } = player;
    const { level } = player.position;
    const [from, to] = player.position.x > object.x ? [EAST, WEST] : [WEST, EAST];
    await onObstacle(player, async () => {
        for (const [swing, stage] of STAGES.entries()) {
            player.playAnimation(pickaxe.animation);
            player.playSound(SWING_SOUND);
            await tick();
            const isLast = swing === STAGES.length - 1;
            void showStage(instance, object, stage, isLast ? GONE_TICKS : BETWEEN_SWINGS + 1);
            if (!isLast) {
                await tick();
            }
        }
        await walkOverTo(player, new Position(from.through.x, from.through.y, level));
        await walkOverTo(player, new Position(to.outside.x, to.outside.y, level));
    });
};

export default {
    pluginId: 'rs:ice_queen_rocks',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: ROCKS,
            options: 'investigate',
            walkTo: true,
            handler: ({ player }) => player.sendMessage('These rocks contain nothing interesting. They are just in the way.'),
        },
        { type: 'object_interaction', objectIds: ROCKS, options: 'mine', walkTo: true, handler: mine },
        { type: 'item_on_object', objectIds: [ROCKS], itemIds: PICKAXES.map(({ itemId }) => itemId), walkTo: true, handler: mine },
    ],
} satisfies ContentPlugin;
