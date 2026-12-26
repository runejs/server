import type { Actor } from '@engine/world/actor/actor';
import { Pathfinding } from '@engine/world/actor/pathfinding';
import { Position } from '@engine/world/position';
import type { MoveRestrict } from './move-restrict';

/** A pond of four by four in a meadow: water from 3204,3204 to 3207,3207; a roof over 3200 and 3201 along y 3200 to 3203. */
const WATER = 0x1;
const ROOF = 0x4;
const OBJECT = 0x100;
const STOPS_ARROWS = 0x20000;
const mockSettings = new Map<string, number>();
const mockFlags: number[][] = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => 0));
const mockUnset: null[][] = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => null));

jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: {
            getChunkForWorldPosition: ({ level }: { level: number }) => ({
                position: { x: 0, y: 0, level },
                collisionMap: { insetX: 3200, insetY: 3200, adjacency: mockFlags },
            }),
            getTile: ({ x, y, level }: { x: number; y: number; level: number }) => {
                const settings = level === 0 ? (mockSettings.get(`${x},${y}`) ?? 0) : 0;
                return { settings, blocked: (settings & 0x1) === 0x1, bridge: false };
            },
        },
    },
}));

const instance = { getInstancedChunk: () => ({ collisionMap: { adjacency: mockUnset } }), occupancy: { flags: () => 0 } };
const walks = (moveRestrict: MoveRestrict, size = 1): Pathfinding =>
    new Pathfinding({ position: new Position(3204, 3204, 0), size, stoppedByFlags: 0, instance, moveRestrict } as unknown as Actor);
const at = (x: number, y: number): Position => new Position(3200 + x, 3200 + y, 0);

describe('where an NPC walks', () => {
    beforeEach(() => {
        mockSettings.clear();
        mockFlags.forEach(column => column.fill(0));
        for (let x = 4; x < 8; x++) {
            for (let y = 4; y < 8; y++) {
                mockSettings.set(`${3200 + x},${3200 + y}`, WATER);
            }
        }
        for (let y = 0; y < 4; y++) {
            mockSettings.set(`3200,${3200 + y}`, ROOF);
            mockSettings.set(`3201,${3200 + y}`, ROOF);
        }
    });

    it('is the water alone for a duck: never ashore, nor diagonally past the bank', () => {
        const duck = walks('blocked');
        expect(duck.canStep(at(4, 4), at(5, 4))).toBe(true);
        expect(duck.canStep(at(4, 4), at(5, 5))).toBe(true);
        expect(duck.canStep(at(4, 4), at(3, 4))).toBe(false);
        expect(duck.naiveStep(at(4, 5), at(3, 8))).toMatchObject({ x: 3204, y: 3206 });
        mockSettings.delete('3205,3204');
        expect(duck.canStep(at(4, 4), at(5, 5))).toBe(false);
    });

    it('keeps a duck off what stands in the water', () => {
        mockFlags[5][4] = OBJECT;
        expect(walks('blocked').canStep(at(4, 4), at(5, 4))).toBe(false);
    });

    it('is land and water for a ghast, two tiles wide, and only what stops an arrow stops it', () => {
        const ghast = walks('blocked+normal', 2);
        expect(ghast.canStep(at(2, 4), at(3, 4))).toBe(true);
        expect(ghast.canStep(at(3, 4), at(4, 5))).toBe(true);
        mockFlags[5][4] = OBJECT;
        expect(ghast.canStep(at(3, 4), at(4, 4))).toBe(true);
        mockFlags[5][4] = OBJECT | STOPS_ARROWS;
        expect(ghast.canStep(at(3, 4), at(4, 4))).toBe(false);
    });

    it('is the land for everybody else', () => {
        const goblin = walks('normal');
        expect(goblin.canStep(at(3, 4), at(4, 4))).toBe(false);
        expect(goblin.canStep(at(3, 4), at(3, 5))).toBe(true);
    });

    it('is under a roof or out of doors, for those who keep to either, and nowhere for one that never moves', () => {
        expect(walks('indoors').canStep(at(1, 1), at(0, 1))).toBe(true);
        expect(walks('indoors').canStep(at(1, 1), at(2, 1))).toBe(false);
        expect(walks('outdoors').canStep(at(2, 1), at(1, 1))).toBe(false);
        expect(walks('outdoors').canStep(at(2, 1), at(3, 2))).toBe(true);
        expect(walks('nomove').canStep(at(2, 1), at(3, 1))).toBe(false);
    });

    it('is not asked of what lies between two who fight: a duck reaches whoever stands on the bank', () => {
        expect(walks('blocked').canMoveTo(at(4, 4), at(3, 4))).toBe(true);
    });
});
