import { join } from 'path';
import { decodeLocs } from '@engine/cache/locs-codec';
import { CONFIG, SourceCache } from './source';

/**
 * Against OSRS build 26 (OpenRS2 cache 352): RUNEJS_IMPORT_SOURCE names its folder, holding `disk/cache/` (disk.zip
 * unpacked) and `keys.json`. Skipped without it, as the source is not in git.
 */
const sourceDir = process.env.RUNEJS_IMPORT_SOURCE;
const describeWithSource = sourceDir ? describe : describe.skip;

describeWithSource('the OSRS 26 source', () => {
    const source = () => new SourceCache(join(sourceDir!, 'disk', 'cache'), join(sourceDir!, 'keys.json'), 'openrs2:352');

    it('reads the God Wars squares, decrypted, and its config groups', () => {
        const cache = source();
        for (const square of ['44_82', '44_83', '45_82', '45_83']) {
            const files = cache.square(square)!;
            expect(decodeLocs(files.locs).length).toBeGreaterThan(0);
            expect(files.map.length).toBeGreaterThan(0);
        }
        expect(cache.config(CONFIG.npcs).size).toBe(6479);
        expect(cache.config(CONFIG.sequences).size).toBe(7081);
        expect(cache.keysSha256).toMatch(/^[0-9a-f]{64}$/);
    });
});
