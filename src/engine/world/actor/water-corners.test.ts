import type { Actor } from '@engine/world/actor/actor';
import { Position } from '@engine/world/position';
import { Pathfinding } from './pathfinding';

/**
 * A step past blocked floor, on the river by the Coal Trucks: its log's two tiles (2600 and 2601,3477) can be stood on, the water north and south
 * of them and the log's two ends cannot. Both the step as it is taken and the route as it is planned, over one small map.
 */
const BRIDGE = 0x2;
const BLOCKED = 0x1;
const SOUTH = 3456;
const LOG = { y: 3477, ends: [2599, 2602], from: 2600, to: 2601 };
const mockSettings: Uint8Array[][] = Array.from({ length: 4 }, () => Array.from({ length: 64 }, () => new Uint8Array(64)));
const mockOpen: number[][] = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => 0));
const mockUnset: null[][] = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => null));

jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: {
            getChunkForWorldPosition: ({ level }: { level: number }) => ({
                position: { x: 0, y: 0, level },
                collisionMap: { insetX: 2592, insetY: 3472, adjacency: mockOpen },
            }),
            regionMap: { get: () => ({ mapFile: { tileSettings: mockSettings } }) },
            getTile: ({ x, y, level }: { x: number; y: number; level: number }) => {
                const under = level < 3 && (mockSettings[level + 1][x & 63][y & 63] & 0x2) === 0x2;
                const settings = under ? 0 : mockSettings[level][x & 63][y & 63];
                return { settings, blocked: (settings & 0x1) === 0x1, bridge: (settings & 0x2) === 0x2 };
            },
        },
    },
}));

const floor = (x: number, y: number, blocked: boolean): void => {
    mockSettings[0][x & 63][y & 63] = blocked ? BLOCKED : 0;
};

describe('a step past the corner of a river', () => {
    let steps: [number, number][];
    let pathfinding: Pathfinding;
    const canStep = (from: [number, number], to: [number, number]): boolean =>
        pathfinding.canStep(new Position(...from, 0), new Position(...to, 0));
    const standsAt = (x: number, y: number): void => {
        const walkingQueue = {
            valid: false,
            clear: () => (steps = []),
            add: (nextX: number, nextY: number) => steps.push([nextX, nextY]),
            moving: () => steps.length !== 0,
        };
        const instance = { getInstancedChunk: () => ({ collisionMap: { adjacency: mockUnset } }) };
        pathfinding = new Pathfinding({
            position: new Position(x, y, 0),
            size: 1,
            stoppedByFlags: 0,
            instance,
            walkingQueue,
        } as unknown as Actor);
    };

    beforeEach(() => {
        steps = [];
        for (const level of mockSettings) {
            for (const column of level) {
                column.fill(0);
            }
        }
        // From one end of the map square to the other
        for (let y = SOUTH; y < SOUTH + 64; y++) {
            for (let x = LOG.from; x <= LOG.to; x++) {
                floor(x, y, y !== LOG.y);
            }
        }
        LOG.ends.forEach(x => floor(x, LOG.y, true));
        standsAt(2602, 3476);
    });

    it('is not taken onto the log, nor off it, with water on both corners', () => {
        expect(canStep([2602, 3476], [2601, 3477])).toBe(false);
        expect(canStep([2602, 3478], [2601, 3477])).toBe(false);
        expect(canStep([2600, 3477], [2599, 3478])).toBe(false);
        expect(canStep([2600, 3477], [2601, 3477])).toBe(true);
    });

    it('is not taken with water on one corner either, and is on dry ground', () => {
        LOG.ends.forEach(x => floor(x, LOG.y, false));
        expect(canStep([2602, 3476], [2601, 3477])).toBe(false);
        expect(canStep([2602, 3477], [2601, 3477])).toBe(true);
        expect(canStep([2603, 3476], [2602, 3477])).toBe(true);
    });

    it('is taken past water that a bridge goes over', () => {
        LOG.ends.forEach(x => floor(x, LOG.y, false));
        mockSettings[1][2601 & 63][3476 & 63] = BRIDGE;
        expect(canStep([2602, 3476], [2601, 3477])).toBe(true);
    });

    it('is not planned: the river is crossed by no route while the log can only be reached past a corner', () => {
        const across = (x: number, y: number): boolean => x === 2598 && y === 3477;
        expect(pathfinding.walkToReach(across, 8)).toBe(false);
        expect(steps).toEqual([]);
        LOG.ends.forEach(x => floor(x, LOG.y, false));
        expect(pathfinding.walkToReach(across, 8)).toBe(true);
        expect(steps).toEqual([
            [2602, 3477],
            [2601, 3477],
            [2600, 3477],
            [2599, 3477],
            [2598, 3477],
        ]);
    });
});
