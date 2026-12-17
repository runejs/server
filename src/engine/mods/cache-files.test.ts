import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { frameFramemap } from '@engine/cache/rewriters';
import { decodeVarbitFile, encodeVarbitFile, encodeVarpFile } from '@engine/cache/var-codec';
import { decodeSpotAnimFile, encodeSpotAnimFile } from '@engine/cache/spotanim-codec';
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
        varbits: new KindRegistry('varbits'),
        varps: new KindRegistry('varps'),
        spotanims: new KindRegistry('spotanims'),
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

    it('number its varps first, and its varbits after with their varp renumbered when it moved', () => {
        const cache = join(dir, 'gwd', 'cache');
        mkdirSync(join(cache, 'varps'), { recursive: true });
        mkdirSync(join(cache, 'varbits'), { recursive: true });
        writeFileSync(join(cache, 'varps', 'kill_count.dat'), encodeVarpFile({ gameId: 0 }));
        // Source varp 900 is one of the 435's (it has 911), so it moves; the varbit names it by 900
        writeFileSync(join(cache, 'varbits', 'bandos_kills.dat'), encodeVarbitFile({ gameId: 0, varp: 900, lowBit: 0, highBit: 7 }));
        writeFileSync(join(cache, 'varbits', 'ours.dat'), encodeVarbitFile({ gameId: 0, varp: 12, lowBit: 0, highBit: 1 }));
        const numbers = JSON.parse(readFileSync(join(cache, 'numbers.json'), 'utf8'));
        writeFileSync(
            join(cache, 'numbers.json'),
            JSON.stringify({ ...numbers, varps: { kill_count: 900 }, varbits: { bandos_kills: 3500 } }),
        );
        const kinds = registries();
        const numbered = numberModCacheFiles([readModCacheFiles(mod())!], kinds);
        expect([...numbered.varps.keys()]).toEqual([911]);
        expect(decodeVarbitFile(3500, numbered.varbits.get(3500)!)).toMatchObject({ varp: 911, lowBit: 0, highBit: 7 });
        // A varbit on a varp the mod does not bring keeps it: that varp is the 435's
        const ours = kinds.varbits.idOf('gwd:ours')!;
        expect(decodeVarbitFile(ours, numbered.varbits.get(ours)!)).toMatchObject({ varp: 12 });
    });

    it('number its spot anims, their model and sequence following them where they moved', () => {
        const cache = join(dir, 'gwd', 'cache');
        mkdirSync(join(cache, 'spotanims'), { recursive: true });
        // On the mod's model (27660, kept) and on a 435 model, with a sequence the mod does not bring
        writeFileSync(join(cache, 'spotanims', 'smash.dat'), encodeSpotAnimFile({ gameId: 0, model: 27660, sequence: 7016 }));
        writeFileSync(join(cache, 'spotanims', 'dust.dat'), encodeSpotAnimFile({ gameId: 0, model: 100, sequence: 808 }));
        const numbers = JSON.parse(readFileSync(join(cache, 'numbers.json'), 'utf8'));
        writeFileSync(join(cache, 'numbers.json'), JSON.stringify({ ...numbers, spotanims: { smash: 1202, dust: 50 } }));
        const kinds = registries();
        const numbered = numberModCacheFiles([readModCacheFiles(mod())!], kinds);
        expect(kinds.spotanims.idOf('gwd:smash')).toBe(1202);
        // 50 is one of the 435's: the dust moves past them
        expect(kinds.spotanims.idOf('gwd:dust')).toBeGreaterThanOrEqual(877);
        // The walk sequence is the mod's (7016, kept); the model stays 27660
        expect(decodeSpotAnimFile(1202, numbered.spotanims.get(1202)!)).toMatchObject({ model: 27660, sequence: 7016 });
        const dust = kinds.spotanims.idOf('gwd:dust')!;
        expect(decodeSpotAnimFile(dust, numbered.spotanims.get(dust)!)).toMatchObject({ model: 100, sequence: 808 });
    });
});
