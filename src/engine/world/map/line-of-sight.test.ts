import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { hasLineOfSight, hasLineOfWalk, standable } from './line-of-sight';

/** The flags of a few tiles, by `x,y`; every other tile is open. */
const mockFlags: Record<string, number> = {};
/** Those whose floor the map itself has blocked, by `x,y`. */
const mockRock = new Set<string>();
jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: {
            getTile: ({ x, y }: { x: number; y: number }) => ({ blocked: mockRock.has(`${x},${y}`) }),
            getChunkForWorldPosition: () => ({
                position: { x: 0, y: 0, level: 0 },
                collisionMap: {
                    insetX: 0,
                    insetY: 0,
                    adjacency: new Proxy(
                        {},
                        { get: (_, x) => new Proxy({}, { get: (__, y) => mockFlags[`${String(x)},${String(y)}`] ?? 0 }) },
                    ),
                },
            }),
        },
    },
}));

const instance = { getInstancedChunk: () => ({ collisionMap: { adjacency: [] } }) } as unknown as WorldInstance;
const at = (x: number, y: number) => new Position(x, y, 0);
const sees = (to: Position) => hasLineOfSight(at(10, 10), to, 1, 1, instance);
const walks = (to: Position) => hasLineOfWalk(at(10, 10), to, instance);

describe('the lines of sight and of walk', () => {
    afterEach(() => Object.keys(mockFlags).forEach(tile => delete mockFlags[tile]));

    it('are both open over open ground', () => {
        expect([sees(at(12, 11)), walks(at(12, 11))]).toEqual([true, true]);
    });

    it('part at a fence and at water: seen over, not walked', () => {
        // A fence on the west side of a tile, then a blocked floor
        mockFlags['11,10'] = 0x80;
        expect([sees(at(12, 10)), walks(at(12, 10))]).toEqual([true, false]);
        mockFlags['11,10'] = 0x200000;
        expect([sees(at(12, 10)), walks(at(12, 10))]).toEqual([true, false]);
    });

    it('part at the rock and water of the map, which are not among the collision flags', () => {
        mockRock.add('11,10');
        expect([sees(at(12, 10)), walks(at(12, 10))]).toEqual([true, false]);
        expect([standable(at(11, 10), instance), standable(at(12, 10), instance)]).toEqual([false, true]);
        mockRock.clear();
    });

    it('go by the floor of a map of the instance’s own, laid where the world has none', () => {
        const own: Record<string, number> = { '11,10': 0x200000, '10,11': 0 };
        const column = (x: string) => new Proxy({}, { get: (_, y) => own[`${x},${String(y)}`] });
        const adjacency = new Proxy({}, { get: (_, x) => column(String(x)) });
        const composed = { getInstancedChunk: () => ({ collisionMap: { adjacency } }) } as unknown as WorldInstance;
        const to = (x: number, y: number) => [standable(at(x, y), composed), hasLineOfWalk(at(10, 10), at(x, y), composed)];
        expect([to(11, 10), to(10, 11)]).toEqual([
            [false, false],
            [true, true],
        ]);
    });

    it('do not walk onto a tile with something on it, though it is seen', () => {
        mockFlags['12,10'] = 0x100 | 0x20000;
        expect([sees(at(12, 10)), walks(at(12, 10))]).toEqual([true, false]);
    });

    it('stop both at a wall', () => {
        mockFlags['11,10'] = 0x80 | 0x10000;
        expect([sees(at(12, 10)), walks(at(12, 10))]).toEqual([false, false]);
    });
});
