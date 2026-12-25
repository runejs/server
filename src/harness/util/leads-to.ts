import type { WorldInstance } from '@engine/world/instances';
import { canStandAt, tileFlagsIn } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';

type Tile = [x: number, y: number];

/** The wall flags of leaving a tile west, east, north and south, and of entering the next one from there. */
const STEPS = [
    [-1, 0, 0x80, 0x8],
    [1, 0, 0x8, 0x80],
    [0, 1, 0x2, 0x20],
    [0, -1, 0x20, 0x2],
];
const FARTHEST = 400_000;

/**
 * Whether the ground can be walked from one tile to another by its walls and what stands on it, with every door as it is: for
 * the scenes of the ways, that a player let into a place has a way out of it on foot. It gives up after so many tiles.
 */
export const leadsTo = (instance: WorldInstance, from: Tile, to: Tile, level = 0, farthest = FARTHEST): boolean => {
    const keyOf = (x: number, y: number) => x * 100_000 + y;
    const been = new Set<number>([keyOf(...from)]);
    const queue = [from];
    for (let i = 0; i < queue.length && queue.length < farthest; i++) {
        const [x, y] = queue[i];
        if (x === to[0] && y === to[1]) {
            return true;
        }
        const here = tileFlagsIn(instance, x, y, level);
        for (const [dx, dy, leaving, entering] of STEPS) {
            const next: Tile = [x + dx, y + dy];
            if (
                !been.has(keyOf(...next)) &&
                !(here & leaving) &&
                !(tileFlagsIn(instance, next[0], next[1], level) & entering) &&
                canStandAt(instance, new Position(next[0], next[1], level))
            ) {
                been.add(keyOf(...next));
                queue.push(next);
            }
        }
    }
    return false;
};
