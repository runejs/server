import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { landingAround } from './landing';
import { hasLineOfWalk } from './line-of-sight';

/** The flags of a small world: nothing on any tile but those set. */
const flags = new Map<string, number>();
const rolls: number[] = [];

jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: {
            getTile: () => null,
            getChunkForWorldPosition: () => ({
                position: { x: 0, y: 0, level: 0 },
                collisionMap: {
                    insetX: 0,
                    insetY: 0,
                    adjacency: new Proxy({}, { get: (_, x) => new Proxy({}, { get: (_2, y) => flags.get(`${String(x)},${String(y)}`) }) }),
                },
            }),
        },
    },
}));
jest.mock('@engine/util/rng', () => ({ random: () => rolls.shift() ?? 0 }));

const SOLID = 0x100;
const WALL_NORTH = 0x2;
const WALL_SOUTH = 0x20;
const CENTRE = new Position(100, 100, 0);
const instance = {
    getInstancedChunk: () => ({ collisionMap: { adjacency: new Proxy({}, { get: () => ({}) }) } }),
} as unknown as WorldInstance;

/** Every tile the landing can choose. */
const choices = (): string[] => {
    const seen = new Set<string>();
    for (let roll = 0; roll < 1; roll += 0.01) {
        rolls.push(roll);
        const { x, y } = landingAround(CENTRE, 2, instance);
        seen.add(`${x},${y}`);
    }
    return [...seen].sort();
};

describe('a landing', () => {
    beforeEach(() => {
        flags.clear();
        rolls.length = 0;
    });

    it('may be any tile within two of the middle', () => {
        expect(choices()).toHaveLength(25);
    });

    it('is on no solid object, and not behind one or a wall', () => {
        flags.set('101,100', SOLID);
        // A wall between the second and the third row, all along
        for (let x = 98; x <= 102; x++) {
            flags.set(`${x},101`, WALL_NORTH);
            flags.set(`${x},102`, WALL_SOUTH);
        }
        const open = choices();
        expect(open).not.toContain('101,100');
        expect(open).not.toContain('102,100');
        expect(open.filter(tile => tile.endsWith(',102'))).toEqual([]);
        expect(open).toContain('100,101');
    });

    it('is the middle itself when nothing around is open', () => {
        for (let x = 98; x <= 102; x++) {
            for (let y = 98; y <= 102; y++) {
                flags.set(`${x},${y}`, SOLID);
            }
        }
        expect(choices()).toEqual(['100,100']);
    });
});

describe('a line of walk', () => {
    it('is stopped by a wall from either side, and by what stands on its last tile', () => {
        flags.clear();
        flags.set('100,100', WALL_NORTH);
        flags.set('100,101', WALL_SOUTH);
        const north = new Position(100, 101, 0);
        expect(hasLineOfWalk(CENTRE, north, instance)).toBe(false);
        expect(hasLineOfWalk(north, CENTRE, instance)).toBe(false);
        const east = new Position(101, 100, 0);
        expect(hasLineOfWalk(CENTRE, east, instance)).toBe(true);
        flags.set('101,100', SOLID);
        expect(hasLineOfWalk(CENTRE, east, instance)).toBe(false);
    });
});
