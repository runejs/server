import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { frameFramemap } from '@engine/cache/rewriters';
import { SequenceDefinition, encodeSequenceFile } from '@engine/cache/sequence-codec';
import { type CacheKind, KindRegistry } from '@engine/config/kind-registries';
import { numberModCacheFiles, readModCacheFiles } from './cache-files';
import type { Mod } from './manifest';

/** A mod's raw files as GWD's will come: source numbers past ours where they are free, and two that clash. */
describe("a mod's raw cache files", () => {
    let dir: string;
    const registries = (): Record<CacheKind, KindRegistry> => ({
        models: new KindRegistry('models'),
        frames: new KindRegistry('frames'),
        framemaps: new KindRegistry('framemaps'),
        sequences: new KindRegistry('sequences'),
    });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'mod-cache-'));
        const cache = join(dir, 'gwd', 'cache');
        for (const sub of ['models', 'framemaps', 'frames/general_graardor', 'sequences']) {
            mkdirSync(join(cache, sub), { recursive: true });
        }
        writeFileSync(join(cache, 'models', 'general_graardor.dat'), Buffer.from([1, 2, 3]));
        writeFileSync(join(cache, 'framemaps', 'general_graardor.dat'), Buffer.from([9, 9]));
        // A frame naming its framemap by the source's number, 1003
        const frame = Buffer.from([0x03, 0xeb, 7, 7, 7]);
        writeFileSync(join(cache, 'frames', 'general_graardor', '0.dat'), frame);
        writeFileSync(join(cache, 'frames', 'general_graardor', '3.dat'), frame);
        const walk = Object.assign(new SequenceDefinition(), {
            gameId: 7016,
            frames: [
                { length: 4, frame: 1124 * 65536 + 0 },
                { length: 4, frame: 1124 * 65536 + 3 },
            ],
            frameSounds: [0x010203],
        });
        writeFileSync(join(cache, 'sequences', 'general_graardor_walk.dat'), encodeSequenceFile(walk, 'newer'));
        writeFileSync(
            join(cache, 'numbers.json'),
            JSON.stringify({
                models: { general_graardor: 27660 },
                framemaps: { general_graardor: 1003 },
                frames: { general_graardor: 1124 },
                sequences: { general_graardor_walk: 7016 },
            }),
        );
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const mod = (): Mod => ({ namespace: 'gwd', dir: join(dir, 'gwd'), manifest: {} as Mod['manifest'] });

    it('keep their source numbers where free, and only the clashes renumber, their references with them', () => {
        const files = readModCacheFiles(mod())!;
        const numbered = numberModCacheFiles([files], registries());
        expect([...numbered.models.keys()]).toEqual([27660]);
        // 1003 and 1124 are the 435's own: the next free numbers above them
        expect([...numbered.framemaps.keys()]).toEqual([1202]);
        expect([...numbered.frames.keys()]).toEqual([1341]);
        const frames = numbered.frames.get(1341)!;
        expect([...frames.keys()]).toEqual([0, 3]);
        expect([...frames.values()].map(frameFramemap)).toEqual([1202, 1202]);
        const walk = numbered.sequences.get(7016)!;
        expect(walk.frames).toEqual([
            { length: 4, frame: 1341 * 65536 + 0 },
            { length: 4, frame: 1341 * 65536 + 3 },
        ]);
        expect(walk.frameSounds).toEqual([0x010203]);
        expect(numbered.bytes.gwd).toBeGreaterThan(0);
    });

    it('is nothing for a mod without a cache folder', () => {
        expect(readModCacheFiles({ ...mod(), dir: join(dir, 'none') })).toBeNull();
    });
});
