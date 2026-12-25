import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';
import { Sound, onObstacle, pDelay, tick, walkOverTo } from '@plugins/skills/agility/obstacles';

/**
 * Cave mouths that anybody may walk into, and the ways back out: the Fremennik Slayer Dungeon east of Rellekka, the skeletal
 * wyverns' cavern in the Asgarnian Ice Dungeon, the Goblin Cave east of the Fishing Guild, and the dungeon under Witchaven's old
 * ruin, which asked for nothing in 2006 (the RuneScape wiki, 29 December 2006): only what lies behind its false wall is The Slug
 * Menace's.
 */

const SLAYER_DUNGEON = { in: 'rs:object/4499', out: 'rs:object/4500' };
const ICY_CAVERN = { in: 'rs:object/10596', out: 'rs:object/10595' };
const OLD_RUIN = { in: 'rs:object/18266', out: 'rs:object/18427' };
const GOBLIN_CAVE = { in: 'rs:object/2', out: 'rs:object/13' };

const into =
    (x: number, y: number, line?: string): objectInteractionActionHandler =>
    ({ player }) => {
        if (player.teleport(new Position(x, y)) && line) {
            player.sendMessage(line);
        }
    };

/** Where a player stands to crawl into the Goblin Cave, and where the mud pile brings them out again. */
const BEFORE_GOBLIN_CAVE = new Position(2623, 3391);
const IN_GOBLIN_CAVE = new Position(2620, 9797);
/** human_longcrawl. */
const CRAWL = 2796;
/** human_reachforladder. */
const REACH_UP = 828;

/**
 * Into the Goblin Cave, as OSRS records it four times (cap1694 t876, t1611 and t5666, cap1702 t4444): two ticks after arriving,
 * a step to the middle of the mouth; four ticks on, the crawl; the tick after, the player is in. Lost City 377 has another line
 * and no crawl (mcannon_cave.rs2); the recordings go before it.
 */
const crawlIn: objectInteractionActionHandler = ({ player }) =>
    onObstacle(player, async () => {
        await pDelay(1);
        if (player.position.equals(BEFORE_GOBLIN_CAVE)) {
            await tick();
        } else {
            await walkOverTo(player, BEFORE_GOBLIN_CAVE);
        }
        await pDelay(2);
        player.playAnimation(CRAWL);
        player.playSound(Sound.CLIMBING_LOOP, 2, 4);
        await tick();
        player.stopAnimation();
        player.teleport(IN_GOBLIN_CAVE.copy());
    });

/** Out over the mud pile (Lost City 377's mcanmudpile): the reach up, and a tick later the player is outside. */
const climbOut: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(REACH_UP);
    await player.delayManager.applyDelay(1);
    player.teleport(BEFORE_GOBLIN_CAVE.copy());
};

export default {
    pluginId: 'rs:cave_mouths',
    hooks: [
        // The tick after the player gets there, as recorded (cap90 t4137, cap1768 t7056); the way out is Lost City 377's
        // (slayer_cave.rs2)
        { type: 'object_interaction', objectIds: SLAYER_DUNGEON.in, options: 'enter', walkTo: true, handler: into(2808, 10002) },
        { type: 'object_interaction', objectIds: SLAYER_DUNGEON.out, options: 'enter', walkTo: true, handler: into(2796, 3615) },
        // Both ways as recorded, the line on the way out alone (cap465 t478 and t1192)
        { type: 'object_interaction', objectIds: ICY_CAVERN.in, options: 'enter', walkTo: true, handler: into(3056, 9555) },
        {
            type: 'object_interaction',
            objectIds: ICY_CAVERN.out,
            options: 'enter',
            walkTo: true,
            handler: into(3056, 9562, 'You leave the icy cavern.'),
        },
        // Down two ticks after arriving, as recorded (cap3965).
        // UNVERIFIED (MR-39): that nothing is played on the way, which that recording could not show, and the way up, taken to come
        // out where one goes in. A recording of both would settle them.
        {
            type: 'object_interaction',
            objectIds: OLD_RUIN.in,
            options: 'climb-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: into(2696, 9684),
        },
        {
            type: 'object_interaction',
            objectIds: OLD_RUIN.out,
            at: { x: 2696, y: 9682, level: 0 },
            options: 'climb-up',
            walkTo: true,
            scriptArriveDelay: true,
            handler: into(2697, 3283),
        },
        { type: 'object_interaction', objectIds: GOBLIN_CAVE.in, options: 'enter', walkTo: true, arriveDelay: false, handler: crawlIn },
        { type: 'object_interaction', objectIds: GOBLIN_CAVE.out, options: 'climb-over', walkTo: true, handler: climbOut },
    ],
} as ContentPlugin;
