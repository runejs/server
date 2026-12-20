import { Js5Store } from '@engine/cache/js5';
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
        sounds: new KindRegistry('sounds'),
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

    it("take the lowest numbers past the 435's, whatever their source's, their references with them", () => {
        const files = readModCacheFiles(mod())!;
        const numbered = numberModCacheFiles([files], registries());
        // The first free past the 435's 19340 models, 1202 framemaps, 1341 frame groups and 5108 sequences
        expect([...numbered.models.keys()]).toEqual([19340]);
        expect([...numbered.framemaps.keys()]).toEqual([1202]);
        expect([...numbered.frames.keys()]).toEqual([1341]);
        const frames = numbered.frames.get(1341)!;
        expect([...frames.keys()]).toEqual([0, 3]);
        // The frames named the framemap by its source's 1003, the walk its frames by 1124: both follow
        expect([...frames.values()].map(frameFramemap)).toEqual([1202, 1202]);
        const walk = numbered.sequences.get(5108)!;
        expect(walk.frames).toEqual([
            { length: 4, frame: 1341 * 65536 + 0 },
            { length: 4, frame: 1341 * 65536 + 3 },
        ]);
        expect(walk.frameSounds).toEqual([0x010203]);
        expect(numbered.bytes.gwd).toBeGreaterThan(0);
    });

    it("number its sounds past the 435s, its sequences' frame sounds with them, and refuse a sound the client cannot read", () => {
        const cache = join(dir, 'gwd', 'cache');
        mkdirSync(join(cache, 'sounds'), { recursive: true });
        // The gong, one of the 435's own sounds, as a stand-in for a sound the 435 lacks
        const sound = Js5Store.open('cache').groupFiles(4, 71).get(0)!;
        writeFileSync(join(cache, 'sounds', 'general_graardor_smash.dat'), sound);
        // The walk names the mod's sound by its source's 3889 (loops and radius 0x45), and a 435 sound, 258
        const walk = Object.assign(new SequenceDefinition(), {
            gameId: 7016,
            frames: [{ length: 4, frame: 1124 * 65536 }],
            frameSounds: [(3889 << 8) | 0x45, 0, 0x010203],
        });
        writeFileSync(join(cache, 'sequences', 'general_graardor_walk.dat'), encodeSequenceFile(walk, 'newer'));
        const numbers = JSON.parse(readFileSync(join(cache, 'numbers.json'), 'utf8'));
        writeFileSync(join(cache, 'numbers.json'), JSON.stringify({ ...numbers, sounds: { general_graardor_smash: 3889 } }));

        const kinds = registries();
        const numbered = numberModCacheFiles([readModCacheFiles(mod())!], kinds);
        expect([...numbered.sounds]).toEqual([[3239, sound]]);
        expect(kinds.sounds.idOf('gwd:general_graardor_smash')).toBe(3239);
        expect(numbered.sequences.get(5108)!.frameSounds).toEqual([(3239 << 8) | 0x45, 0, 0x010203]);

        writeFileSync(join(cache, 'sounds', 'general_graardor_smash.dat'), sound.subarray(0, sound.length - 1));
        expect(() => readModCacheFiles(mod())).toThrow(
            /gwd's sounds\/general_graardor_smash.dat is not a sound the client can read: it is cut short/,
        );
    });

    it('is nothing for a mod without a cache folder', () => {
        expect(readModCacheFiles({ ...mod(), dir: join(dir, 'none') })).toBeNull();
    });

    it('number its songs and jingles in their archives, past the 435s, and refuse an unlisted file', () => {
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
            { key: 'gwd:armadyl_theme', name: 'Armadyl Alliance', archive: 'song', id: 647, file: join(music, 'armadyl_theme.mid') },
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
        // The varp moves to the first past the 435's 911; the varbit names it by its source's 900, and follows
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
        const kills = kinds.varbits.idOf('gwd:bandos_kills')!;
        expect(kills).toBeGreaterThanOrEqual(2866);
        expect(decodeVarbitFile(kills, numbered.varbits.get(kills)!)).toMatchObject({ varp: 911, lowBit: 0, highBit: 7 });
        // A varbit on a varp the mod does not bring keeps it: that varp is the 435's
        const ours = kinds.varbits.idOf('gwd:ours')!;
        expect(decodeVarbitFile(ours, numbered.varbits.get(ours)!)).toMatchObject({ varp: 12 });
    });

    it('number its spot anims, their model and sequence following them where they moved', () => {
        const cache = join(dir, 'gwd', 'cache');
        mkdirSync(join(cache, 'spotanims'), { recursive: true });
        // On the mod's model (its source's 27660) and walk (7016), and on a 435 model with a 435 sequence
        writeFileSync(join(cache, 'spotanims', 'smash.dat'), encodeSpotAnimFile({ gameId: 0, model: 27660, sequence: 7016 }));
        writeFileSync(join(cache, 'spotanims', 'dust.dat'), encodeSpotAnimFile({ gameId: 0, model: 100, sequence: 808 }));
        const numbers = JSON.parse(readFileSync(join(cache, 'numbers.json'), 'utf8'));
        writeFileSync(join(cache, 'numbers.json'), JSON.stringify({ ...numbers, spotanims: { smash: 1202, dust: 50 } }));
        const kinds = registries();
        const numbered = numberModCacheFiles([readModCacheFiles(mod())!], kinds);
        const smash = kinds.spotanims.idOf('gwd:smash')!;
        // Both past the 435's 877 spot anims
        expect(new Set([smash, kinds.spotanims.idOf('gwd:dust')])).toEqual(new Set([877, 878]));
        // The mod's model and walk moved, and the graphic names them where they went
        expect(decodeSpotAnimFile(smash, numbered.spotanims.get(smash)!)).toMatchObject({
            model: kinds.models.idOf('gwd:general_graardor'),
            sequence: kinds.sequences.idOf('gwd:general_graardor_walk'),
        });
        const dust = kinds.spotanims.idOf('gwd:dust')!;
        expect(decodeSpotAnimFile(dust, numbered.spotanims.get(dust)!)).toMatchObject({ model: 100, sequence: 808 });
    });
});
