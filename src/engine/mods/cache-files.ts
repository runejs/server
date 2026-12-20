import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { basename, join, resolve } from 'path';
import { z } from 'zod';
import { rewriteFrameFramemap, rewriteSequenceFrames, rewriteSequenceSounds } from '@engine/cache/rewriters';
import { type SequenceDefinition, decodeSequenceFile } from '@engine/cache/sequence-codec';
import { soundFileProblem } from '@engine/cache/sound-codec';
import { rewriteSpotAnim } from '@engine/cache/spotanim-codec';
import { rewriteVarbitVarp } from '@engine/cache/var-codec';
import type { CacheKind, KindRegistry } from '@engine/config/kind-registries';
import { type Mod, ModError } from '@engine/mods/manifest';
import { type ModSquareFiles, type SquareName, readModSquares } from '@engine/mods/map-squares';

/**
 * A mod's raw cache files (docs/MODS.md#cache), under its `cache/`, each named by its slug, so its key is
 * `<namespace>:<slug>` in its kind:
 * - `models/<slug>.dat`, a model as the cache stores it;
 * - `framemaps/<slug>.dat`;
 * - `frames/<slug>/<file>.dat`, a frame group's frames by their own file ids;
 * - `sequences/<slug>.dat`, in the newer sequence format;
 * - `music/<slug>.mid`, a song or jingle as a standard MIDI file, each listed in `music/songs.json` as
 *   `{ <slug>: { name, archive: 'song' | 'jingle' } }`;
 * - `maps/m<x>_<y>.dat` and `l<x>_<y>.dat`, a map square, unencrypted (map-squares);
 * - `varbits/<slug>.dat` and `varps/<slug>.dat`, config groups 14 and 16's definitions (var-codec);
 * - `spotanims/<slug>.dat`, config group 13's graphics (spotanim-codec);
 * - `sounds/<slug>.dat`, a sound effect as archive 4 stores it (sound-codec): each must read to its last byte;
 * - `numbers.json`, `{ <kind>: { <slug>: <source number> } }`, the numbers its source gave them (the importer writes
 *   it): the registry keeps one where it is free, and the frames, sequences and squares name each other by them.
 */
export interface ModCacheFiles {
    namespace: string;
    models: Map<string, Buffer>;
    framemaps: Map<string, Buffer>;
    frames: Map<string, Map<number, Buffer>>;
    sequences: Map<string, Buffer>;
    /** Varbits and varps (config groups 14 and 16) in the 435's layout; a varbit names its varp by source number. */
    varbits: Map<string, Buffer>;
    varps: Map<string, Buffer>;
    /** Spot anims in the 435's layout, naming their model and sequence by source number. */
    spotanims: Map<string, Buffer>;
    /** Sound effects in the 435's synth format, each read to its last byte. */
    sounds: Map<string, Buffer>;
    music: Map<string, ModMusicFile>;
    /** Its map squares (map-squares), by `<x>_<y>`. */
    squares: Map<SquareName, ModSquareFiles>;
    /** The tags its mod.json overrides: a 435 square it may replace is one (`map:m50_50`). */
    overrides: string[];
    /** Source numbers by kind; `objects` numbers the objects its squares place. */
    numbers: Partial<Record<CacheKind | 'npcs' | 'objects' | 'items', Record<string, number>>>;
}

/** A song or jingle a mod brings: its name in the music tab, its archive, and its MIDI file's path. */
export interface ModMusicFile {
    name: string;
    archive: 'song' | 'jingle';
    path: string;
}

/** A mod's song or jingle with its key and number, as the song registry takes it. */
export interface ModSong {
    key: string;
    name: string;
    archive: 'song' | 'jingle';
    id: number;
    /** The MIDI file, absolute. */
    file: string;
}

const MusicListSchema = z.record(
    z.string().regex(/^[a-z0-9_]+$/),
    z.object({ name: z.string().min(1).max(40), archive: z.enum(['song', 'jingle']) }).strict(),
);

/** A mod's music/: every listed slug with its .mid, every .mid listed; a mod without music/ has none. */
const readMusic = (dir: string, namespace: string): Map<string, ModMusicFile> => {
    if (!isDirectory(dir)) {
        return new Map();
    }
    const listPath = join(dir, 'songs.json');
    const list = existsSync(listPath) ? MusicListSchema.parse(JSON.parse(readFileSync(listPath, 'utf8'))) : {};
    const midis = readdirSync(dir)
        .filter(name => name.endsWith('.mid'))
        .map(name => basename(name, '.mid'));
    const problems = [
        ...Object.keys(list)
            .filter(slug => !midis.includes(slug))
            .map(slug => `${namespace}'s music/songs.json lists ${slug}, but music/${slug}.mid is not there`),
        ...midis.filter(slug => !list[slug]).map(slug => `${namespace}'s music/${slug}.mid is not listed in music/songs.json`),
    ];
    if (problems.length) {
        throw new ModError(problems);
    }
    return new Map(
        Object.entries(list)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([slug, { name, archive }]) => [slug, { name, archive, path: resolve(dir, `${slug}.mid`) }]),
    );
};

const isDirectory = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

const datFiles = (dir: string): Map<string, Buffer> =>
    new Map(
        isDirectory(dir)
            ? readdirSync(dir)
                  .filter(name => name.endsWith('.dat'))
                  .sort()
                  .map(name => [basename(name, '.dat'), readFileSync(join(dir, name))])
            : [],
    );

/** A mod's raw cache files, or null for a mod without a `cache/` folder. */
export const readModCacheFiles = (mod: Mod): ModCacheFiles | null => {
    const dir = join(mod.dir, 'cache');
    if (!isDirectory(dir)) {
        return null;
    }
    const framesDir = join(dir, 'frames');
    const frames = new Map<string, Map<number, Buffer>>(
        isDirectory(framesDir)
            ? readdirSync(framesDir)
                  .filter(slug => isDirectory(join(framesDir, slug)))
                  .sort()
                  .map(slug => [slug, new Map([...datFiles(join(framesDir, slug))].map(([file, bytes]) => [Number(file), bytes]))])
            : [],
    );
    const numbersPath = join(dir, 'numbers.json');
    const problems: string[] = [];
    const squares = readModSquares(join(dir, 'maps'), mod.namespace, problems);
    const sounds = datFiles(join(dir, 'sounds'));
    for (const [slug, file] of sounds) {
        const problem = soundFileProblem(file);
        if (problem) {
            problems.push(`${mod.namespace}'s sounds/${slug}.dat is not a sound the client can read: ${problem}`);
        }
    }
    if (problems.length) {
        throw new ModError(problems);
    }
    return {
        namespace: mod.namespace,
        models: datFiles(join(dir, 'models')),
        framemaps: datFiles(join(dir, 'framemaps')),
        frames,
        sequences: datFiles(join(dir, 'sequences')),
        varbits: datFiles(join(dir, 'varbits')),
        varps: datFiles(join(dir, 'varps')),
        spotanims: datFiles(join(dir, 'spotanims')),
        sounds,
        music: readMusic(join(dir, 'music'), mod.namespace),
        squares,
        overrides: mod.manifest.overrides ?? [],
        numbers: existsSync(numbersPath) ? JSON.parse(readFileSync(numbersPath, 'utf8')) : {},
    };
};

/** Every mod's raw cache files, numbered by the registries and with their references rewritten: what the build writes. */
export interface ModCacheGroups {
    models: Map<number, Buffer>;
    framemaps: Map<number, Buffer>;
    frames: Map<number, Map<number, Buffer>>;
    sequences: Map<number, SequenceDefinition>;
    /** Varbit and varp files at their registered ids, each varbit's varp renumbered with the varps. */
    varbits: Map<number, Buffer>;
    varps: Map<number, Buffer>;
    /** Spot anim files at their registered ids, model and sequence renumbered where they moved. */
    spotanims: Map<number, Buffer>;
    /** Sound effects at their registered ids, for archive 4. */
    sounds: Map<number, Buffer>;
    /** Every mod's map squares, their objects renumbered: placed after the objects load (config-handler). */
    squares: Map<SquareName, ModSquareFiles>;
    /** Every mod's songs and jingles, numbered in their archives' registries; the song registry carries them to the build. */
    songs: ModSong[];
    /** Each mod's raw bytes, for the build's log: what it costs the data file before compression. */
    bytes: Record<string, number>;
}

export const emptyModCacheGroups = (): ModCacheGroups => ({
    models: new Map(),
    framemaps: new Map(),
    frames: new Map(),
    sequences: new Map(),
    varbits: new Map(),
    varps: new Map(),
    spotanims: new Map(),
    sounds: new Map(),
    squares: new Map(),
    songs: [],
    bytes: {},
});

/**
 * Gives every mod's raw files their numbers (the source's where free, docs/MODS.md#numbering) and rewrites the references
 * between them that moved: a frame's framemap and a sequence's frame groups, by the source numbers in the mod's
 * numbers.json. A reference to a number the mod does not bring (a 435 framemap) stays as it is.
 */
export const numberModCacheFiles = (mods: ModCacheFiles[], registries: Record<CacheKind, KindRegistry>): ModCacheGroups => {
    const out: ModCacheGroups = emptyModCacheGroups();
    for (const mod of mods) {
        // The keepers first in every kind, so a clash's new number never takes one this mod's files bring
        const slugs: [CacheKind, Iterable<string>][] = [
            ['models', mod.models.keys()],
            ['framemaps', mod.framemaps.keys()],
            ['frames', mod.frames.keys()],
            ['sequences', mod.sequences.keys()],
            ['varps', mod.varps.keys()],
            ['varbits', mod.varbits.keys()],
            ['spotanims', mod.spotanims.keys()],
            ['sounds', mod.sounds.keys()],
            ['songs', [...mod.music].filter(([, music]) => music.archive === 'song').map(([slug]) => slug)],
            ['jingles', [...mod.music].filter(([, music]) => music.archive === 'jingle').map(([slug]) => slug)],
        ];
        // A new key takes the lowest number free (docs/MODS.md#numbering), in the order the mod lists its files
        for (const [kind, kindSlugs] of slugs) {
            for (const slug of kindSlugs) {
                registries[kind].assign(`${mod.namespace}:${slug}`);
            }
        }
        const assign = (kind: CacheKind, slug: string) => registries[kind].assign(`${mod.namespace}:${slug}`);
        /** Source number to registered number, for the kind's slugs this mod brings. */
        const moved = (kind: CacheKind, slugs: Iterable<string>) => {
            const map = new Map<number, number>();
            for (const slug of slugs) {
                const source = mod.numbers[kind]?.[slug];
                const id = assign(kind, slug);
                if (source !== undefined) {
                    map.set(source, id);
                }
            }
            return (number: number) => map.get(number) ?? number;
        };
        let bytes = 0;
        const modelId = moved('models', mod.models.keys());
        for (const [slug, model] of mod.models) {
            out.models.set(assign('models', slug), model);
            bytes += model.length;
        }
        const framemap = moved('framemaps', mod.framemaps.keys());
        for (const [slug, file] of mod.framemaps) {
            out.framemaps.set(assign('framemaps', slug), file);
            bytes += file.length;
        }
        const frameGroup = moved('frames', mod.frames.keys());
        for (const [slug, files] of mod.frames) {
            const rewritten = new Map([...files].map(([file, bytes]) => [file, rewriteFrameFramemap(bytes, framemap)]));
            out.frames.set(assign('frames', slug), rewritten);
            bytes += [...files.values()].reduce((sum, file) => sum + file.length, 0);
        }
        // Before the sequences: their frame sounds name the mod's sounds by source number
        const soundId = moved('sounds', mod.sounds.keys());
        for (const [slug, file] of mod.sounds) {
            out.sounds.set(assign('sounds', slug), file);
            bytes += file.length;
        }
        const sequenceId = moved('sequences', mod.sequences.keys());
        for (const [slug, file] of mod.sequences) {
            const id = assign('sequences', slug);
            const sequence = rewriteSequenceSounds(rewriteSequenceFrames(decodeSequenceFile(id, file, 'newer'), frameGroup), soundId);
            out.sequences.set(id, { ...sequence, gameId: id });
            bytes += file.length;
        }
        const varp = moved('varps', mod.varps.keys());
        for (const [slug, file] of mod.varps) {
            out.varps.set(assign('varps', slug), file);
            bytes += file.length;
        }
        for (const [slug, file] of mod.varbits) {
            const id = assign('varbits', slug);
            out.varbits.set(id, rewriteVarbitVarp(file, id, varp));
            bytes += file.length;
        }
        for (const [slug, file] of mod.spotanims) {
            const id = assign('spotanims', slug);
            out.spotanims.set(id, rewriteSpotAnim(file, id, modelId, sequenceId));
            bytes += file.length;
        }
        for (const [slug, { name, archive, path }] of mod.music) {
            const id = assign(archive === 'song' ? 'songs' : 'jingles', slug);
            out.songs.push({ key: `${mod.namespace}:${slug}`, name, archive, id, file: path });
            bytes += statSync(path).size;
        }
        for (const { map, locs } of mod.squares.values()) {
            bytes += map.length + locs.length;
        }
        out.bytes[mod.namespace] = bytes;
    }
    return out;
};
