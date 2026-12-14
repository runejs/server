import type { LandscapeObject } from '@runejs/filestore';
import { type TileFlags, reachesObject } from './reach';

// Sizes and the sides closed to approach, as the 435 cache has them
const CONFIGS: Record<number, { sizeX: number; sizeY: number; face: number }> = {
    // Staircase up: two by three, approached from the south only
    1725: { sizeX: 2, sizeY: 3, face: 11 },
    // A ladder, approached from any side
    1747: { sizeX: 1, sizeY: 1, face: 0 },
    1533: { sizeX: 1, sizeY: 1, face: 0 },
};

jest.mock('@server/game/game-server', () => ({
    filestore: {
        configStore: { objectStore: { getObject: (id: number) => ({ rendering: CONFIGS[id] }) } },
    },
}));

const WALL_NORTH = 0x2;
const WALL_SOUTH = 0x20;

const open: TileFlags = () => 0;
const object = (objectId: number, x: number, y: number, type: number, orientation: number): LandscapeObject =>
    ({ objectId, x, y, level: 0, type, orientation }) as LandscapeObject;

describe('reaching an object', () => {
    describe('a door closing the north edge of its tile', () => {
        const door = object(1533, 100, 100, 0, 1);

        it('is reached on its own tile', () => {
            expect(reachesObject(open, { x: 100, y: 100 }, door)).toBe(true);
        });

        it('is reached from across the edge it closes', () => {
            expect(reachesObject(open, { x: 100, y: 101 }, door)).toBe(true);
        });

        it('is not reached from behind its tile, a tile short', () => {
            expect(reachesObject(open, { x: 100, y: 99 }, door)).toBe(false);
        });

        it('is not reached from a corner', () => {
            expect(reachesObject(open, { x: 101, y: 101 }, door)).toBe(false);
            expect(reachesObject(open, { x: 99, y: 99 }, door)).toBe(false);
        });

        it('is reached from beside it along the wall', () => {
            expect(reachesObject(open, { x: 101, y: 100 }, door)).toBe(true);
            expect(reachesObject(open, { x: 99, y: 100 }, door)).toBe(true);
        });

        it('is not reached from beside it through another wall', () => {
            // A wall between the tile beside and the door's tile
            const walled: TileFlags = (x, y) => (x === 101 && y === 100 ? 0x80 : 0);
            expect(reachesObject(walled, { x: 101, y: 100 }, door)).toBe(false);
        });
    });

    describe('a staircase climbed from its foot', () => {
        const stairs = object(1725, 100, 100, 10, 0);

        it('is reached from the tiles at its foot', () => {
            expect(reachesObject(open, { x: 100, y: 99 }, stairs)).toBe(true);
            expect(reachesObject(open, { x: 101, y: 99 }, stairs)).toBe(true);
        });

        it('is not reached from its sides or its top', () => {
            expect(reachesObject(open, { x: 99, y: 101 }, stairs)).toBe(false);
            expect(reachesObject(open, { x: 102, y: 101 }, stairs)).toBe(false);
            expect(reachesObject(open, { x: 100, y: 103 }, stairs)).toBe(false);
        });

        it('turns its foot with it', () => {
            // A quarter turn clockwise: the foot faces west and the footprint is three by two
            const turned = object(1725, 100, 100, 10, 1);
            expect(reachesObject(open, { x: 99, y: 100 }, turned)).toBe(true);
            expect(reachesObject(open, { x: 100, y: 99 }, turned)).toBe(false);
        });
    });

    describe('a ladder', () => {
        const ladder = object(1747, 100, 100, 10, 0);

        it('is reached from a tile sharing a side', () => {
            expect(reachesObject(open, { x: 100, y: 101 }, ladder)).toBe(true);
            expect(reachesObject(open, { x: 99, y: 100 }, ladder)).toBe(true);
        });

        it('is not reached from a corner', () => {
            expect(reachesObject(open, { x: 101, y: 101 }, ladder)).toBe(false);
        });

        it('is not reached through a wall', () => {
            const walled: TileFlags = (x, y) => (x === 100 && y === 101 ? WALL_SOUTH : x === 100 && y === 99 ? WALL_NORTH : 0);
            expect(reachesObject(walled, { x: 100, y: 101 }, ladder)).toBe(false);
            expect(reachesObject(walled, { x: 100, y: 99 }, ladder)).toBe(false);
        });
    });
});
