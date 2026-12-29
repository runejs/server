import type { Actor } from '@engine/world/actor/actor';
import { Position } from '@engine/world/position';
import { Pathfinding } from './pathfinding';

const mockSearches: number[] = [];
let mockTilesRead = 0;
/** Open ground without end, as the void past the map's edge is to a search. */
jest.mock('@engine/world/map/search-flags', () => ({
    SearchFlags: class {
        public constructor(_instance: unknown, _x: number, _y: number, size: number) {
            mockSearches.push(size);
        }
        public open(): boolean {
            mockTilesRead++;
            return true;
        }
        public cornerOpen(): boolean {
            return true;
        }
    },
}));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

describe('a search for a route', () => {
    const FROM = { x: 3096, y: 3468 };
    /** The dungeons lie this far north of the land above them, on the same level: how far one who climbs out goes. */
    const UNDERGROUND = 6400;
    let steps: [number, number][];
    let pathfinding: Pathfinding;

    beforeEach(() => {
        mockSearches.length = 0;
        mockTilesRead = 0;
        steps = [];
        const walkingQueue = {
            valid: false,
            clear: () => (steps = []),
            add: (x: number, y: number) => steps.push([x, y]),
            moving: () => steps.length !== 0,
        };
        pathfinding = new Pathfinding({ position: new Position(FROM.x, FROM.y, 0), size: 1, walkingQueue } as unknown as Actor);
    });

    it('goes no farther than the 128-tile square of the game, however far the target is', () => {
        const target = new Position(FROM.x, FROM.y + UNDERGROUND, 0);
        pathfinding.walkTo(target, { pathingSearchRadius: UNDERGROUND + 2, ignoreDestination: true });
        const near = { x: target.x, y: target.y, width: 1, length: 1 };
        expect(pathfinding.walkToReach((x, y) => x === target.x && y === target.y, UNDERGROUND + 2, near)).toBe(false);
        expect(steps).toEqual([]);
        // 64 each way, the tile itself, and a rim of one that a step over the edge would read
        expect(mockSearches).toEqual([131, 131]);
        expect(mockTilesRead).toBeLessThan(2 * 129 * 129 * 8);
    });

    it('still finds a target as far as the client lets one click', () => {
        pathfinding.walkTo(new Position(FROM.x + 52, FROM.y - 52, 0), { pathingSearchRadius: 76 });
        expect(steps).toEqual([[FROM.x + 52, FROM.y - 52]]);
    });

    it('is followed by its turns and its end, as waypoints are, and not by each tile between', () => {
        const by = (...ways: [number, number][]) => ways.map(([dx, dy]) => ({ x: FROM.x + dx, y: FROM.y + dy }));
        expect(pathfinding.follow(by([1, 1], [2, 2], [3, 2], [4, 2], [4, 3]))).toBe(true);
        expect(steps).toEqual(by([2, 2], [4, 2], [4, 3]).map(({ x, y }) => [x, y]));
        expect(pathfinding.follow(by([1, 0]))).toBe(true);
        expect(steps).toEqual([[FROM.x + 1, FROM.y]]);
        expect(pathfinding.follow([])).toBe(false);
    });

    describe('asked for one thing after another', () => {
        const at = (dx: number, dy: number) => new Position(FROM.x + dx, FROM.y + dy, 0);
        const SHUT_OFF = at(0, 200);

        it('takes the first of several tiles, though another is nearer', () => {
            expect(
                pathfinding
                    .search(64)
                    .toFirstOf([at(9, 0), at(2, 0)])
                    ?.at(-1),
            ).toEqual({ x: FROM.x + 9, y: FROM.y });
        });

        it('passes over those that are shut off, however many', () => {
            const route = pathfinding.search(64).toFirstOf([SHUT_OFF, at(0, 201), at(0, 202), at(7, 0), at(2, 0)]);
            expect(route?.at(-1)).toEqual({ x: FROM.x + 7, y: FROM.y });
        });

        it('goes over the map once for all of it, and finds the same as if it were the first question', () => {
            const search = pathfinding.search(64);
            expect(search.toFirstOf([SHUT_OFF])).toBeNull();
            const all = mockTilesRead;
            expect(search.toFirstOf([])).toBeNull();
            expect(search.to((x, y) => x === FROM.x + 3 && y === FROM.y + 1)).toHaveLength(3);
            expect(search.near({ x: SHUT_OFF.x, y: SHUT_OFF.y, width: 1, length: 1 })).toBeNull();
            expect(search.near({ x: FROM.x, y: FROM.y + 70, width: 1, length: 1 })).toHaveLength(64);
            expect(mockSearches).toHaveLength(1);
            expect(mockTilesRead).toBe(all);
        });

        it('is over as soon as a newer one begins', () => {
            const search = pathfinding.search(64);
            pathfinding.search(16);
            expect(() => search.toFirstOf([at(2, 0)])).toThrow('a newer one');
        });
    });
});
