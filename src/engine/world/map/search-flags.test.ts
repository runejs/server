import type { WorldInstance } from '@engine/world/instances';
import { SearchFlags } from './search-flags';

/**
 * What a route search reads of a tile, as Pathfinding.movementPermitted and findLocalCornerChunk read it: the
 * instance's own flags where it has set them, the world's otherwise, no way in where the world holds none; and a
 * diagonal's corners on the level above where that is a bridge.
 */

const WALL_WEST = 0x80;
const BRIDGE = 0x2;
const BLOCKED = 0x1;

// One chunk's flags per level (8 x 8, south-west corner 3200,3200), the world's and an instance's copy
const world: Record<number, (number | null)[][]> = {};
const instanced: Record<number, (number | undefined | null)[][]> = {};
const grid = <T>(fill: T): T[][] => Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => fill));
// The region's map settings by level, x and y (64 x 64, south-west corner 3200,3200)
const settings: Uint8Array[][] = Array.from({ length: 4 }, () => Array.from({ length: 64 }, () => new Uint8Array(64)));

jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: {
            getChunkForWorldPosition: (position: { level: number }) => ({
                position: { x: 0, y: 0, level: position.level },
                collisionMap: { insetX: 3200, insetY: 3200, adjacency: world[position.level] },
            }),
            regionMap: { get: () => ({ mapFile: { tileSettings: settings } }) },
            getTile: () => null,
        },
    },
}));

const instance = {
    getInstancedChunk: (_x: number, _y: number, level: number) => ({ collisionMap: { adjacency: instanced[level] } }),
} as unknown as WorldInstance;

describe('the flags a route search reads', () => {
    beforeEach(() => {
        for (let level = 0; level < 4; level++) {
            world[level] = grid<number | null>(0);
            instanced[level] = grid<number | undefined | null>(null);
            for (const column of settings[level]) column.fill(0);
        }
    });

    const flags = () => new SearchFlags(instance, 3200, 3200, 8, 0);

    it("reads the world's flags where the instance has set none", () => {
        world[0][3][4] = WALL_WEST;
        expect(flags().open(3203, 3204, WALL_WEST)).toBe(false);
        expect(flags().open(3203, 3205, WALL_WEST)).toBe(true);
    });

    it("reads the instance's own flags over the world's, an unset entry as none", () => {
        world[0][3][4] = WALL_WEST;
        instanced[0][3][4] = 0;
        expect(flags().open(3203, 3204, WALL_WEST)).toBe(true);
        world[0][3][5] = WALL_WEST;
        instanced[0][3][5] = undefined;
        expect(flags().open(3203, 3205, WALL_WEST)).toBe(true);
        instanced[0][3][6] = WALL_WEST;
        expect(flags().open(3203, 3206, WALL_WEST)).toBe(false);
    });

    it('lets no step in where the world holds no flags', () => {
        world[0][3][4] = null;
        expect(flags().open(3203, 3204, 0x1)).toBe(false);
    });

    it("reads a diagonal's corner on the level above where that is a bridge, not where a bridge is above that", () => {
        world[0][2][2] = WALL_WEST;
        world[1][2][2] = 0;
        expect(flags().cornerOpen(3202, 3202, WALL_WEST)).toBe(false);
        settings[1][2][2] = BRIDGE;
        expect(flags().cornerOpen(3202, 3202, WALL_WEST)).toBe(true);
        // A bridge above the bridge makes it walkable ground, read on its own level again
        settings[2][2][2] = BRIDGE;
        expect(flags().cornerOpen(3202, 3202, WALL_WEST)).toBe(false);
    });

    it('refuses blocked floor (water) as the walk does, under the step and on its corners, though the collision map holds none', () => {
        settings[0][3][4] = BLOCKED;
        expect(flags().open(3203, 3204, 0x1280120)).toBe(false);
        expect(flags().open(3203, 3205, 0x1280120)).toBe(true);
        expect(flags().cornerOpen(3203, 3204, 0x1280108)).toBe(false);
        expect(flags().cornerOpen(3203, 3205, 0x1280108)).toBe(true);
    });

    it('reads blocked floor under a bridge as walkable ground, as getTile reads it', () => {
        settings[0][3][4] = BLOCKED;
        settings[1][3][4] = BRIDGE;
        expect(flags().open(3203, 3204, 0x1280120)).toBe(true);
        expect(flags().cornerOpen(3203, 3204, 0x1280120)).toBe(true);
    });

    it('refuses the ground under a bridge that is blocked itself, whatever lies below it', () => {
        settings[1][3][4] = BRIDGE | BLOCKED;
        expect(flags().open(3203, 3204, 0x1280120)).toBe(false);
        expect(flags().cornerOpen(3203, 3204, 0x1280108)).toBe(false);
    });
});
