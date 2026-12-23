import { createHash } from 'crypto';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { dirname, join, relative, sep } from 'path';

/*
 * What a built cache was made from, kept beside it: a build is only used again when all of it is the same, on the machine that
 * made it or on one it was shipped to (deploy/host/deploy.sh).
 */

/** The groups the registries give a version, by the registry's own name for them. */
export type VersionedGroup = 'items' | 'npcs' | 'objects' | 'sequences' | 'varbits' | 'varps' | 'spotanims';

export interface BuildInputs {
    /** The builder's own code and the libraries that compress for it. */
    builder: string;
    /** The source cache's files. */
    source: string;
    /** The mods loaded, each with its version and, for a remote one, its commit. */
    mods: string[];
    /** What the item group hashes to. */
    hash: string;
    /** What the added songs hash to; absent when the build added none. */
    music?: string;
    /** What the soundbank hashes to; absent when the build had none. */
    soundbank?: string;
    /** What the NPC group hashes to; absent when the build kept the source cache's. */
    npcs?: string;
    /** What the object group hashes to; absent when the build kept the source cache's. */
    objects?: string;
    /** What the mods' raw files and the sequence group hash to; absent when the build wrote none. */
    modCache?: string;
    /** The version each group the config makes was given; one no registry records is absent, and no build has it. */
    versions: Partial<Record<VersionedGroup, number>>;
}

export interface BuildStamp extends BuildInputs {
    version: number;
    crc: number;
    itemCount: number;
    /** Every file the build wrote, with what it hashes to. */
    files: Record<string, string>;
}

export const BUILD_STAMP_FILE = 'built.json';
export const CACHE_FILE = /^main_file_cache\.(dat2|idx\d+)$/;

const sha1 = (bytes: Buffer | string): string => createHash('sha1').update(bytes).digest('hex');

/** The files under a folder and what each hashes to, by path; those with a dot in front (.DS_Store, .keep) are nobody's. */
const hashFiles = (dir: string, wanted: (name: string) => boolean = () => true): Record<string, string> =>
    Object.fromEntries(
        readdirSync(dir, { recursive: true, withFileTypes: true })
            .filter(entry => entry.isFile() && !entry.name.startsWith('.') && wanted(entry.name))
            .map(entry => join(entry.parentPath, entry.name))
            .map((path): [string, string] => [relative(dir, path).split(sep).join('/'), sha1(readFileSync(path))])
            .sort(([a], [b]) => (a < b ? -1 : 1)),
    );

export const hashFolder = (dir: string, wanted?: (name: string) => boolean): string => sha1(JSON.stringify(hashFiles(dir, wanted)));

/** An installed package's folder, as `from` finds it: a package need not export its package.json. */
const packageFolder = (name: string, from: string): string => {
    let dir = dirname(require.resolve(name, { paths: [from] }));
    while (packageJson(dir)?.name !== name) {
        if (dir === dirname(dir)) {
            throw new Error(`No package.json of ${name}'s above where it is loaded from.`);
        }
        dir = dirname(dir);
    }
    return dir;
};

const packageJson = (dir: string): { name?: string; version?: string } | undefined => {
    const path = join(dir, 'package.json');
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
};

let builder: string | undefined;

/** The builder is this folder and what compresses for it; what else shapes a build is in the other inputs. */
export const builderHash = (): string => {
    if (builder === undefined) {
        const common = packageFolder('@runejs/common', __dirname);
        const compressjs = packageFolder('compressjs', common);
        const code = hashFolder(__dirname, name => /\.(js|ts)$/.test(name) && !/\.(test|d)\.(js|ts)$/.test(name));
        builder = sha1([code, packageJson(common)?.version, packageJson(compressjs)?.version].join('\0'));
    }
    return builder;
};

export const readBuildStamp = (builtCacheDir: string): BuildStamp | null => {
    const path = join(builtCacheDir, BUILD_STAMP_FILE);
    if (!existsSync(path)) {
        return null;
    }
    try {
        return JSON.parse(readFileSync(path, 'utf8')) as BuildStamp;
    } catch {
        return null;
    }
};

/** What the build in a folder was made from otherwise than `wanted`; nothing when it can be used. */
export const staleInputs = (stamp: BuildStamp, wanted: BuildInputs): string[] =>
    (['builder', 'source', 'mods', 'hash', 'music', 'soundbank', 'npcs', 'objects', 'modCache', 'versions'] as const).filter(
        input => JSON.stringify(stamp[input]) !== JSON.stringify(wanted[input]),
    );

/** What a build wrote, for its stamp. */
export const builtFiles = (builtCacheDir: string): Record<string, string> => hashFiles(builtCacheDir, name => name !== BUILD_STAMP_FILE);

/** The files of a build that are gone, changed or cut short, and cache files it did not write. */
export const brokenFiles = (builtCacheDir: string, stamp: BuildStamp): string[] => {
    const there = builtFiles(builtCacheDir);
    const written = stamp.files ?? {};
    return [
        ...Object.keys(written).filter(name => there[name] !== written[name]),
        ...Object.keys(there).filter(name => CACHE_FILE.test(name) && !(name in written)),
    ];
};
