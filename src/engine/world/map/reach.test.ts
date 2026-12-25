import type { LandscapeObject } from '@runejs/filestore';
import { type TileFlags, reachesEntity, reachesGroundItem, reachesObject } from './reach';

// Sizes and the sides closed to approach, as the 435 cache has them
const CONFIGS: Record<number, { sizeX: number; sizeY: number; face: number }> = {
    // Staircase up: two by three, approached from the south only
    1725: { sizeX: 2, sizeY: 3, face: 11 },
    // A ladder, approached from any side
    1747: { sizeX: 1, sizeY: 1, face: 0 },
    1533: { sizeX: 1, sizeY: 1, face: 0 },
};

jest.mock('@engine/config/config-handler', () => ({
    findObject: (id: number) => ({ rendering: CONFIGS[id] }),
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

/**
 * Using a moving entity (talking to an NPC, trading a player), as rsmod's reached with shape -2 has it.
 */
describe('reaching an entity', () => {
    const WALL_EAST = 0x8;
    const npc = { x: 3200, y: 3200 };

    it('reaches a one-tile NPC from a tile beside it, square on', () => {
        expect(reachesEntity(open, { x: 3201, y: 3200 }, 1, npc, 1)).toBe(true);
        expect(reachesEntity(open, { x: 3200, y: 3199 }, 1, npc, 1)).toBe(true);
    });

    it('does not reach it from a corner, from its own tile, or from further off', () => {
        expect(reachesEntity(open, { x: 3201, y: 3201 }, 1, npc, 1)).toBe(false);
        expect(reachesEntity(open, { x: 3200, y: 3200 }, 1, npc, 1)).toBe(false);
        expect(reachesEntity(open, { x: 3202, y: 3200 }, 1, npc, 1)).toBe(false);
    });

    it('reaches a big NPC from beside any tile of its side, not from under it or its corners', () => {
        expect(reachesEntity(open, { x: 3202, y: 3201 }, 1, npc, 2)).toBe(true);
        expect(reachesEntity(open, { x: 3201, y: 3202 }, 1, npc, 2)).toBe(true);
        expect(reachesEntity(open, { x: 3201, y: 3201 }, 1, npc, 2)).toBe(false);
        expect(reachesEntity(open, { x: 3202, y: 3202 }, 1, npc, 2)).toBe(false);
    });

    it('does not reach it across a wall on its edge', () => {
        const fenced: TileFlags = (x, y) => (x === npc.x && y === npc.y ? WALL_EAST : 0);
        expect(reachesEntity(fenced, { x: 3201, y: 3200 }, 1, npc, 1)).toBe(false);
        expect(reachesEntity(fenced, { x: 3200, y: 3201 }, 1, npc, 1)).toBe(true);
    });
});

describe('reaching an item on the ground', () => {
    const WALL_WEST = 0x80;
    const SOLID = 0x100;
    const item = { x: 3200, y: 3200 };
    const beside = { x: 3199, y: 3200 };
    const itemOn =
        (flags: number): TileFlags =>
        (x, y) =>
            x === item.x && y === item.y ? flags : 0;

    it('takes it from its own tile', () => {
        expect(reachesGroundItem(open, item, item, false)).toBe(true);
    });

    it('is not taken from beside it where it can be stood on', () => {
        expect(reachesGroundItem(open, beside, item, false)).toBe(false);
    });

    it('is taken from beside it off a table, but not from a corner or through a wall', () => {
        expect(reachesGroundItem(itemOn(SOLID), beside, item, false)).toBe(true);
        expect(reachesGroundItem(itemOn(SOLID), { x: 3199, y: 3199 }, item, false)).toBe(false);
        expect(reachesGroundItem(itemOn(SOLID | WALL_WEST), beside, item, false)).toBe(false);
    });

    it('is taken from beside it by a player who cannot take the step', () => {
        expect(reachesGroundItem(open, beside, item, true)).toBe(true);
        expect(reachesGroundItem(open, { x: 3198, y: 3200 }, item, true)).toBe(false);
    });
});
