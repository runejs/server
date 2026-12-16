import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { basename, join, resolve } from 'path';
import { z } from 'zod';
import { rewriteFrameFramemap, rewriteSequenceFrames } from '@engine/cache/rewriters';
import { type SequenceDefinition, decodeSequenceFile } from '@engine/cache/sequence-codec';
import type { CacheKind, KindRegistry } from '@engine/config/kind-registries';
import { type Mod, ModError } from '@engine/mods/manifest';

/**
 * A mod's raw cache files (MODS-PLAN.md 4.3 - 4.5), under its `cache/`, each named by its slug, so its key is
 * `<namespace>:<slug>` in its kind:
 * - `models/<slug>.model`, a model as the cache stores it;
 * - `framemaps/<slug>.framemap`;
 * - `frames/<slug>/<file>.frame`, a frame group's frames by their own file ids;
 * - `sequences/<slug>.seq`, in the newer sequence format;
 * - `music/<slug>.mid`, a song or jingle as a standard MIDI file, each listed in `music/songs.json` as
 *   `{ <slug>: { name, archive: 'song' | 'jingle' } }`;
 * - `numbers.json`, `{ <kind>: { <slug>: <source number> } }`, the numbers its source gave them (the importer writes
 *   it): the registry keeps one where it is free, and the frames and sequences name each other by them.
 */
export interface ModCacheFiles {
    namespace: string;
    models: Map<string, Buffer>;
    framemaps: Map<string, Buffer>;
    frames: Map<string, Map<number, Buffer>>;
    sequences: Map<string, Buffer>;
    music: Map<string, ModMusicFile>;
    numbers: Partial<Record<CacheKind, Record<string, number>>>;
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

/** Each binary kind's extension, so a mod's folder reads at a glance, and what one file of it is. */
const EXTENSIONS = {
    models: { extension: '.model', what: 'a model' },
    framemaps: { extension: '.framemap', what: 'a framemap' },
    frames: { extension: '.frame', what: 'a frame' },
    sequences: { extension: '.seq', what: 'a sequence' },
} as const;

/**
 * The files of one kind in `dir`, by name without the extension. Any other file there is refused rather than left
 * out unseen, `.dat` among them, with the extension it should have; dotfiles (.DS_Store) are skipped.
 */
const kindFiles = (dir: string, kind: keyof typeof EXTENSIONS, where: string, problems: string[]): Map<string, Buffer> => {
    const { extension, what } = EXTENSIONS[kind];
    if (!isDirectory(dir)) {
        return new Map();
    }
    const files = new Map<string, Buffer>();
    for (const name of readdirSync(dir).sort()) {
        if (name.startsWith('.')) {
            continue;
        }
        if (!name.endsWith(extension) || isDirectory(join(dir, name))) {
            problems.push(`${where}/${name}: ${what} is a ${extension} file (${where}/<name>${extension}), so it is not read`);
            continue;
        }
        files.set(basename(name, extension), readFileSync(join(dir, name)));
    }
    return files;
};

/** A mod's raw cache files, or null for a mod without a `cache/` folder. */
export const readModCacheFiles = (mod: Mod): ModCacheFiles | null => {
    const dir = join(mod.dir, 'cache');
    if (!isDirectory(dir)) {
        return null;
    }
    const where = (kind: string) => `${mod.namespace}'s cache/${kind}`;
    const problems: string[] = [];
    const framesDir = join(dir, 'frames');
    const frames = new Map<string, Map<number, Buffer>>();
    for (const slug of isDirectory(framesDir) ? readdirSync(framesDir).sort() : []) {
        if (slug.startsWith('.')) {
            continue;
        }
        if (!isDirectory(join(framesDir, slug))) {
            problems.push(`${where('frames')}/${slug}: a frame group is a folder of .frame files (${where('frames')}/<name>/<file>.frame)`);
            continue;
        }
        const group = new Map<number, Buffer>();
        for (const [file, bytes] of kindFiles(join(framesDir, slug), 'frames', `${where('frames')}/${slug}`, problems)) {
            /^\d+$/.test(file)
                ? group.set(Number(file), bytes)
                : problems.push(`${where('frames')}/${slug}/${file}.frame: a frame is named by its file id (0.frame, 1.frame, ...)`);
        }
        frames.set(slug, group);
    }
    const models = kindFiles(join(dir, 'models'), 'models', where('models'), problems);
    const framemaps = kindFiles(join(dir, 'framemaps'), 'framemaps', where('framemaps'), problems);
    const sequences = kindFiles(join(dir, 'sequences'), 'sequences', where('sequences'), problems);
    let music = new Map<string, ModMusicFile>();
    try {
        music = readMusic(join(dir, 'music'), mod.namespace);
    } catch (error) {
        problems.push(...(error instanceof ModError ? error.reasons : [(error as Error).message]));
    }
    if (problems.length) {
        throw new ModError(problems);
    }
    const numbersPath = join(dir, 'numbers.json');
    return {
        namespace: mod.namespace,
        models,
        framemaps,
        frames,
        sequences,
        music,
        numbers: existsSync(numbersPath) ? JSON.parse(readFileSync(numbersPath, 'utf8')) : {},
    };
};

/** Every mod's raw cache files, numbered by the registries and with their references rewritten: what the build writes. */
export interface ModCacheGroups {
    models: Map<number, Buffer>;
    framemaps: Map<number, Buffer>;
    frames: Map<number, Map<number, Buffer>>;
    sequences: Map<number, SequenceDefinition>;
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
    songs: [],
    bytes: {},
});

/**
 * Gives every mod's raw files their numbers (the source's where free, MODS-PLAN.md 4.1) and rewrites the references
 * between them that moved: a frame's framemap and a sequence's frame groups, by the source numbers in the mod's
 * numbers.json. A reference to a number the mod does not bring (a 435 framemap) stays as it is.
 */
export const numberModCacheFiles = (mods: ModCacheFiles[], registries: Record<CacheKind, KindRegistry>): ModCacheGroups => {
    const out: ModCacheGroups = emptyModCacheGroups();
    for (const mod of mods) {
        const assign = (kind: CacheKind, slug: string) =>
            registries[kind].assignKeeping(`${mod.namespace}:${slug}`, mod.numbers[kind]?.[slug]);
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
        for (const [slug, file] of mod.sequences) {
            const id = assign('sequences', slug);
            out.sequences.set(id, { ...rewriteSequenceFrames(decodeSequenceFile(id, file, 'newer'), frameGroup), gameId: id });
            bytes += file.length;
        }
        for (const [slug, { name, archive, path }] of mod.music) {
            const id = assign(archive === 'song' ? 'songs' : 'jingles', slug);
            out.songs.push({ key: `${mod.namespace}:${slug}`, name, archive, id, file: path });
            bytes += statSync(path).size;
        }
        out.bytes[mod.namespace] = bytes;
    }
    return out;
};
