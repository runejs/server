const getMapFile = jest.fn();
const getLandscapeFile = jest.fn();

jest.mock('@server/game/game-server', () => ({ filestore: {} }));
jest.mock('@engine/cache/map-square-files', () => ({
    readMapFile: (_filestore: unknown, x: number, y: number) => getMapFile(x, y),
    readLandscapeFile: (_filestore: unknown, x: number, y: number) => getLandscapeFile(x, y),
}));

// A chunk asks the world to load its map square; the tests give it the squares themselves
jest.mock('@engine/world', () => ({ activeWorld: { chunkManager: { registerMapRegion: () => undefined } } }));
// Collision needs an object's config; where the object is registered does not
jest.mock('@engine/config/config-handler', () => ({ findObject: () => null }));

import { Position } from '@engine/world/position';
import { ChunkManager } from './chunk-manager';

describe('a map square the cache does not have', () => {
    beforeEach(() => {
        getMapFile.mockReset().mockReturnValue(null);
        getLandscapeFile.mockReset();
    });

    it('is looked for once, as void, and its landscape never', () => {
        const chunks = new ChunkManager();
        chunks.registerMapRegion(40, 146);
        chunks.registerMapRegion(40, 146);
        expect(getMapFile).toHaveBeenCalledTimes(1);
        expect(getLandscapeFile).not.toHaveBeenCalled();
        expect(chunks.regionMap.has('40,146')).toBe(false);
    });

    it('is looked for once too when its file fails to decode', () => {
        getMapFile.mockImplementation(() => {
            throw new Error('bad file');
        });
        const chunks = new ChunkManager();
        chunks.registerMapRegion(50, 50);
        chunks.registerMapRegion(50, 50);
        expect(getMapFile).toHaveBeenCalledTimes(1);
    });
});

describe('where a map object is registered', () => {
    /** A map square's tile settings, every tile 0 but those given, as [level, localX, localY, settings]. */
    const settings = (flags: [number, number, number, number][]): number[][][] => {
        const levels = [0, 1, 2, 3].map(() => Array.from({ length: 64 }, () => new Array(64).fill(0)));
        for (const [level, x, y, value] of flags) {
            levels[level][x][y] = value;
        }
        return levels;
    };
    const door = (level: number) => ({ objectId: 6728, x: 3568, y: 9684, level, type: 0, orientation: 3 });
    const mapFile = (flags: [number, number, number, number][]) => ({ regionX: 55, regionY: 151, tileSettings: settings(flags) });
    const found = (chunks: ChunkManager, level: number) => {
        const at = new Position(3568, 9684, level);
        return chunks.getChunkForWorldPosition(at).getFilestoreLandscapeObject(6728, at);
    };

    it('stays on its own level when only another level carries the bridge flag (the Barrows tunnels, flagged on level 0)', () => {
        const chunks = new ChunkManager();
        chunks.registerObjects([door(0)] as never, mapFile([[0, 48, 20, 6]]) as never);
        expect(found(chunks, 0)).not.toBeNull();
        const crypt = new ChunkManager();
        crypt.registerObjects([door(3)] as never, mapFile([[0, 48, 20, 6]]) as never);
        expect(found(crypt, 3)).not.toBeNull();
    });

    it('goes a level down under a bridge on level 1, as the client places it', () => {
        const chunks = new ChunkManager();
        chunks.registerObjects([door(1)] as never, mapFile([[1, 48, 20, 2]]) as never);
        expect(found(chunks, 0)).not.toBeNull();
        expect(found(chunks, 1)).toBeNull();
    });
});

describe('the floor of a tile', () => {
    const WATER = 1;
    const BRIDGE = 2;
    const tileUnder = (ground: number, above: number) => {
        const chunks = new ChunkManager();
        const levels = [0, 1, 2, 3].map(() => Array.from({ length: 64 }, () => new Array(64).fill(0)));
        levels[0][48][20] = ground;
        levels[1][48][20] = above;
        chunks.regionMap.set('55,151', { objects: [], mapFile: { tileSettings: levels } } as never);
        return chunks.getTile(new Position(3568, 9684, 0));
    };

    it("is its own where nothing goes over it, and the bridge's where one does: open over water, shut where the bridge is", () => {
        expect(tileUnder(WATER, 0).blocked).toBe(true);
        expect(tileUnder(WATER, BRIDGE).blocked).toBe(false);
        expect(tileUnder(0, BRIDGE | WATER).blocked).toBe(true);
        expect(tileUnder(0, BRIDGE | WATER).bridge).toBe(false);
    });

    it('is known to the first who asks, of a square that nobody has loaded', () => {
        const settings = [0, 1, 2, 3].map(() => Array.from({ length: 64 }, () => new Array(64).fill(WATER)));
        getMapFile.mockReset().mockReturnValue({ tileSettings: settings });
        getLandscapeFile.mockReset().mockReturnValue({ landscapeObjects: [] });
        expect(new ChunkManager().getTile(new Position(3200, 3200, 0)).blocked).toBe(true);
    });
});
