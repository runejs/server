import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import { decodeMapTiles, readLandscapeFile, readMapFile } from './map-square-files';

/** Every third square each way; a run over all of them (SAMPLE 1) takes a minute, nearly all of it the library's reading. */
const SAMPLE = 3;

describe("a map square's files", () => {
    it("read as the filestore's own reader reads them, on one square in nine of the 435", async () => {
        const xteas = await loadXteaRegionFiles('data/config/xteas');
        // One each: a file the library could not open once reads as another kind of nothing the second time
        const [ours, { regionStore }] = [new Filestore('cache', { xteas }), new Filestore('cache', { xteas })];
        const same = (one: object | null, other: object | null): boolean =>
            one === null || other === null
                ? one === other
                : Object.entries(other).every(([field, value]) => JSON.stringify(one[field as never]) === JSON.stringify(value));
        const differing: string[] = [];
        const read = { maps: 0, landscapes: 0 };
        for (let x = 0; x < 128; x += SAMPLE) {
            for (let y = 0; y < 256; y += SAMPLE) {
                const map = readMapFile(ours, x, y);
                const landscape = readLandscapeFile(ours, x, y);
                read.maps += map ? 1 : 0;
                read.landscapes += landscape ? 1 : 0;
                if (!same(map, regionStore.getMapFile(x, y))) {
                    differing.push(`m${x}_${y}`);
                }
                if (!same(landscape, regionStore.getLandscapeFile(x, y))) {
                    differing.push(`l${x}_${y}`);
                }
            }
        }
        expect(differing).toEqual([]);
        expect(read.maps).toBeGreaterThan(50);
        expect(read.landscapes).toBeGreaterThan(read.maps * 0.8);
    }, 60_000);

    it('refuses an m-file that ends too soon', () => {
        expect(() => decodeMapTiles(Buffer.from([1, 5, 0, 0]))).toThrow('ends inside its tiles, at byte 4');
    });
});
