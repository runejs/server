import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { frameFramemap } from '@engine/cache/rewriters';
import { SequenceDefinition, encodeSequenceFile } from '@engine/cache/sequence-codec';
import { type CacheKind, KindRegistry } from '@engine/config/kind-registries';
import { numberModCacheFiles, readModCacheFiles } from './cache-files';
import { type Mod, ModError } from './manifest';

/** A mod's raw files as GWD's will come: source numbers past ours where they are free, and two that clash. */
describe("a mod's raw cache files", () => {
    let dir: string;
    const registries = (): Record<CacheKind, KindRegistry> => ({
        models: new KindRegistry('models'),
        frames: new KindRegistry('frames'),
        framemaps: new KindRegistry('framemaps'),
        sequences: new KindRegistry('sequences'),
        songs: new KindRegistry('songs'),
        jingles: new KindRegistry('jingles'),
    });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'mod-cache-'));
        const cache = join(dir, 'gwd', 'cache');
        for (const sub of ['models', 'framemaps', 'frames/general_graardor', 'sequences']) {
            mkdirSync(join(cache, sub), { recursive: true });
        }
        writeFileSync(join(cache, 'models', 'general_graardor.model'), Buffer.from([1, 2, 3]));
        writeFileSync(join(cache, 'framemaps', 'general_graardor.framemap'), Buffer.from([9, 9]));
        // A frame naming its framemap by the source's number, 1003
        const frame = Buffer.from([0x03, 0xeb, 7, 7, 7]);
        writeFileSync(join(cache, 'frames', 'general_graardor', '0.frame'), frame);
        writeFileSync(join(cache, 'frames', 'general_graardor', '3.frame'), frame);
        const walk = Object.assign(new SequenceDefinition(), {
            gameId: 7016,
            frames: [
                { length: 4, frame: 1124 * 65536 + 0 },
                { length: 4, frame: 1124 * 65536 + 3 },
            ],
            frameSounds: [0x010203],
        });
        writeFileSync(join(cache, 'sequences', 'general_graardor_walk.seq'), encodeSequenceFile(walk, 'newer'));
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

    it('number its songs and jingles in their archives, keeping a free source number, and refuse an unlisted file', () => {
        const music = join(dir, 'gwd', 'cache', 'music');
        mkdirSync(music, { recursive: true });
        writeFileSync(join(music, 'armadyl_theme.mid'), Buffer.from('MThd'));
        writeFileSync(join(music, 'victory.mid'), Buffer.from('MThd'));
        writeFileSync(
            join(music, 'songs.json'),
            JSON.stringify({
                armadyl_theme: { name: 'Armadyl Alliance', archive: 'song' },
                victory: { name: 'Victory', archive: 'jingle' },
            }),
        );
        const numbers = JSON.parse(readFileSync(join(dir, 'gwd', 'cache', 'numbers.json'), 'utf8'));
        writeFileSync(join(dir, 'gwd', 'cache', 'numbers.json'), JSON.stringify({ ...numbers, songs: { armadyl_theme: 700 } }));
        const numbered = numberModCacheFiles([readModCacheFiles(mod())!], registries());
        expect(numbered.songs).toEqual([
            { key: 'gwd:armadyl_theme', name: 'Armadyl Alliance', archive: 'song', id: 700, file: join(music, 'armadyl_theme.mid') },
            { key: 'gwd:victory', name: 'Victory', archive: 'jingle', id: 234, file: join(music, 'victory.mid') },
        ]);
        writeFileSync(join(music, 'stray.mid'), Buffer.from('MThd'));
        expect(() => readModCacheFiles(mod())).toThrow(ModError);
    });

    it("refuse a file without its kind's extension, naming the one it should have, and skip dotfiles", () => {
        const cache = join(dir, 'gwd', 'cache');
        writeFileSync(join(cache, 'models', '.DS_Store'), '');
        writeFileSync(join(cache, 'models', 'old.dat'), Buffer.from([1]));
        writeFileSync(join(cache, 'sequences', 'walk.dat'), Buffer.from([0]));
        writeFileSync(join(cache, 'frames', 'general_graardor', 'first.frame'), Buffer.from([0]));
        const failure = (() => {
            try {
                readModCacheFiles(mod());
            } catch (error) {
                return error as ModError;
            }
        })();
        expect(failure).toBeInstanceOf(ModError);
        expect(failure!.reasons).toEqual([
            "gwd's cache/frames/general_graardor/first.frame: a frame is named by its file id (0.frame, 1.frame, ...)",
            "gwd's cache/models/old.dat: a model is a .model file (gwd's cache/models/<name>.model), so it is not read",
            "gwd's cache/sequences/walk.dat: a sequence is a .seq file (gwd's cache/sequences/<name>.seq), so it is not read",
        ]);
    });
});
