const getMapFile = jest.fn();
const getLandscapeFile = jest.fn();

jest.mock('@server/game/game-server', () => ({
    filestore: {
        regionStore: {
            getMapFile: (x: number, y: number) => getMapFile(x, y),
            getLandscapeFile: (x: number, y: number) => getLandscapeFile(x, y),
        },
    },
}));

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
