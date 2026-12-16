import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { basename, join } from 'path';
import { rewriteFrameFramemap, rewriteSequenceFrames } from '@engine/cache/rewriters';
import { type SequenceDefinition, decodeSequenceFile } from '@engine/cache/sequence-codec';
import type { CacheKind, KindRegistry } from '@engine/config/kind-registries';
import type { Mod } from '@engine/mods/manifest';

/**
 * A mod's raw cache files (MODS-PLAN.md 4.3 - 4.5), under its `cache/`, each named by its slug, so its key is
 * `<namespace>:<slug>` in its kind:
 * - `models/<slug>.dat`, a model as the cache stores it;
 * - `framemaps/<slug>.dat`;
 * - `frames/<slug>/<file>.dat`, a frame group's frames by their own file ids;
 * - `sequences/<slug>.dat`, in the newer sequence format;
 * - `numbers.json`, `{ <kind>: { <slug>: <source number> } }`, the numbers its source gave them (the importer writes
 *   it): the registry keeps one where it is free, and the frames and sequences name each other by them.
 */
export interface ModCacheFiles {
    namespace: string;
    models: Map<string, Buffer>;
    framemaps: Map<string, Buffer>;
    frames: Map<string, Map<number, Buffer>>;
    sequences: Map<string, Buffer>;
    numbers: Partial<Record<CacheKind, Record<string, number>>>;
}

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
    return {
        namespace: mod.namespace,
        models: datFiles(join(dir, 'models')),
        framemaps: datFiles(join(dir, 'framemaps')),
        frames,
        sequences: datFiles(join(dir, 'sequences')),
        numbers: existsSync(numbersPath) ? JSON.parse(readFileSync(numbersPath, 'utf8')) : {},
    };
};

/** Every mod's raw cache files, numbered by the registries and with their references rewritten: what the build writes. */
export interface ModCacheGroups {
    models: Map<number, Buffer>;
    framemaps: Map<number, Buffer>;
    frames: Map<number, Map<number, Buffer>>;
    sequences: Map<number, SequenceDefinition>;
    /** Each mod's raw bytes, for the build's log: what it costs the data file before compression. */
    bytes: Record<string, number>;
}

/**
 * Gives every mod's raw files their numbers (the source's where free, MODS-PLAN.md 4.1) and rewrites the references
 * between them that moved: a frame's framemap and a sequence's frame groups, by the source numbers in the mod's
 * numbers.json. A reference to a number the mod does not bring (a 435 framemap) stays as it is.
 */
export const numberModCacheFiles = (mods: ModCacheFiles[], registries: Record<CacheKind, KindRegistry>): ModCacheGroups => {
    const out: ModCacheGroups = { models: new Map(), framemaps: new Map(), frames: new Map(), sequences: new Map(), bytes: {} };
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
        out.bytes[mod.namespace] = bytes;
    }
    return out;
};
