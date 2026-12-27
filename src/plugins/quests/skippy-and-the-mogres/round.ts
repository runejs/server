import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { pick, waits } from '@plugins/npcs/by-itself';

/**
 * Skippy up and down the shore, a tile a tick, for ever: he does not stop for whoever talks to him, and at whatever they have done for him he goes on
 * throwing bottles, one every 31 ticks. As OSRS recording 3299 has him, t17366 to t17396 and the same again to t17427; for two ticks before a throw and two after
 * it he stands. (A third round there cuts a corner. Recordings 1434 and 3467 have his bottles on the same beat for 1,116 and 15,000 ticks.)
 */
const SHORE = 3195;
const ROW = 3196;
type Tile = readonly [x: number, y: number];
const along = (from: number, to: number, y: number): Tile[] =>
    Array.from({ length: Math.abs(to - from) + 1 }, (_, n) => [from + Math.sign(to - from) * n, y] as const);
const stands = (ticks: number): null[] => new Array(ticks).fill(null);
/** Where he steps to in each tick of a round, or nowhere. */
export const ROUND: readonly (Tile | null)[] = [
    [2975, 3194],
    [2976, 3195],
    [2976, 3196],
    ...along(2977, 2984, SHORE),
    ...stands(1),
    [2983, 3195],
    ...along(2983, 2976, ROW),
    ...stands(5),
    [2975, 3195],
    [2975, 3194],
    [2974, 3194],
    ...stands(2),
];
/** The middle one of the five in which he stands. */
export const THROWS_AT = 23;
/** The step he takes first, from where he comes into the world (2983,3196). */
const BEGINS_AT = 14;

const SHOUTS = [
    `I'll get you, I'll get you all!`,
    `Mudskippers, thousands of them!`,
    `I've got a bottle with your name on it!`,
    `The horror...The horror...`,
];
const THROW = { animation: 929, graphic: { id: 50, height: 96, delay: 0 }, sound: 'rs:sound/skippy_throwglass_throw' } as const;
/** The bottle: recorded from height 163 to 146, on its way in the 41st cycle, 46 and five for each tile until it is there. */
const BOTTLE = { id: 49, from: 41, to: 37, sets: 41, lands: 46, perTile: 5, slope: 15, offset: 11 } as const;
const INTO_THE_SEA = new Position(2981, 3190);
const SMASH = { sound: 'rs:sound/skippy_throwglass_impact', after: 3, radius: 10 } as const;
/** Fifteen tiles every way. */
const SEEN_WITHIN = 31;

const throwsBottle = async (skippy: Npc): Promise<void> => {
    const { instanceId } = skippy.instance;
    const from = skippy.position.copy();
    skippy.say(pick(SHOUTS));
    skippy.playAnimation(THROW.animation);
    skippy.playGraphics(THROW.graphic);
    skippy.playSound(THROW.sound);
    const [dx, dy] = [INTO_THE_SEA.x - from.x, INTO_THE_SEA.y - from.y];
    const lands = BOTTLE.lands + BOTTLE.perTile * Math.max(Math.abs(dx), Math.abs(dy));
    for (const { outgoingPackets } of activeWorld.findNearbyPlayers(from, SEEN_WITHIN, instanceId)) {
        outgoingPackets.sendProjectile(from, dx, dy, BOTTLE.id, BOTTLE.from, BOTTLE.to, lands, 0, BOTTLE.sets, BOTTLE.slope, BOTTLE.offset);
    }
    await activeWorld.ticks(SMASH.after);
    activeWorld.playLocationSound(INTO_THE_SEA, instanceId, SMASH.sound, 1, SMASH.radius, SMASH.radius);
};

/** Those of him who took a step in the tick before. */
const onHisFeet = new WeakSet<Npc>();

export const staggersAbout: npcInitActionHandler = async ({ npc: skippy }) => {
    skippy.haltRandomMovement();
    try {
        for (let n = BEGINS_AT; ; n = (n + 1) % ROUND.length) {
            await waits(skippy, 1);
            const tile = ROUND[n];
            if (tile) {
                skippy.walkingQueue.clear();
                skippy.walkingQueue.valid = true;
                // Nobody who stands in his way stops him
                skippy.walkingQueue.scripted = true;
                skippy.walkingQueue.add(...tile);
                onHisFeet.add(skippy);
            } else {
                onHisFeet.delete(skippy);
            }
            if (n === THROWS_AT) {
                void throwsBottle(skippy);
            }
        }
    } catch {
        // Gone from the world
    }
};

/** Whether he is walking just now: whoever would drench him waits until he stands. */
export const isStaggering = (skippy: Npc): boolean => onHisFeet.has(skippy);
