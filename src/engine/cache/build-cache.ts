import { createHash } from 'crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { ItemDetails } from '@engine/config/item-config';
import type { ItemRegistry } from '@engine/config/item-registry';
import { logger } from '@runejs/common';
import { ItemConfig, encodeItemFile } from './item-codec';
import { Js5Store, containerCrc, encodeGroupFiles } from './js5';

/**
 * Builds the game cache the client downloads from the items in config. The source cache supplies every index the
 * config does not describe; the item group (index 2, group 10) is encoded from the loaded items and the reference
 * table rewritten around it, and the result is written to the built directory the update server serves. The group's
 * version rises only when its bytes change, so an unchanged config produces an unchanged cache and the client
 * downloads nothing.
 */

export interface BuildCacheOptions {
    sourceCacheDir: string;
    builtCacheDir: string;
    items: { [key: string]: ItemDetails };
    registry: ItemRegistry;
}

export interface BuildCacheResult {
    /** False when the built directory already held this exact item group. */
    changed: boolean;
    version: number;
    hash: string;
    /** The CRC the reference table holds for the item group. */
    crc: number;
    itemCount: number;
}

/** What the last build wrote, kept beside the cache so a rebuild can tell it is current. */
export interface BuildStamp {
    hash: string;
    version: number;
    crc: number;
    itemCount: number;
}

const ITEM_INDEX = 2;
const ITEM_GROUP = 10;
export const BUILD_STAMP_FILE = 'built.json';
const MAX_GROUP_VERSION = 0xffff;
const CACHE_FILE = /^main_file_cache\.(dat2|idx\d+)$/;

/**
 * One file per id up to the highest the registry has handed out (an item added live and folded sits in the live range,
 * above the counter); an id no item holds is an empty definition, one byte.
 */
export const encodeItemGroup = (items: { [key: string]: ItemDetails }, registry: ItemRegistry): { files: Buffer[]; hash: string } => {
    const byId = new Map<number, ItemDetails>();
    for (const item of Object.values(items)) {
        byId.set(item.gameId, item);
    }
    const files: Buffer[] = [];
    for (let id = 0; id < registry.idEnd; id++) {
        files.push(encodeItemFile(byId.get(id)?.definition ?? new ItemConfig()));
    }
    return { files, hash: createHash('sha1').update(encodeGroupFiles(files)).digest('hex') };
};

export const readBuildStamp = (builtCacheDir: string): BuildStamp | null => {
    const path = join(builtCacheDir, BUILD_STAMP_FILE);
    if (!existsSync(path) || !existsSync(join(builtCacheDir, 'main_file_cache.dat2'))) {
        return null;
    }
    try {
        return JSON.parse(readFileSync(path, 'utf8')) as BuildStamp;
    } catch {
        return null;
    }
};

/**
 * Builds when the built directory is not this config's. With a read-only registry (the deployed server, CI) the
 * registry must already record this exact group: a changed group needs a new version, which only a writable
 * registry, on a developer's machine, may hand out and commit.
 */
export const buildCache = (options: BuildCacheOptions): BuildCacheResult => {
    const { registry, builtCacheDir } = options;
    const { files, hash } = encodeItemGroup(options.items, registry);
    const itemCount = files.length;

    const stamp = readBuildStamp(builtCacheDir);
    if (stamp && stamp.hash === hash && registry.hash.items === hash) {
        return { changed: false, version: stamp.version, hash, crc: stamp.crc, itemCount };
    }

    const version = registry.hash.items === hash ? registry.versions.items : registry.versions.items + 1;
    if (registry.hash.items !== hash && registry.readonly && !registry.shuffled) {
        throw new Error(
            'The item group built from config is not the one the item registry records, and the registry is read-only here. ' +
                "Run 'npm run cache:build' where the registry is writable and commit data/config/item-registry.json.",
        );
    }
    if (version > MAX_GROUP_VERSION) {
        throw new Error(`The item group's version would be ${version}, more than the client's 16-bit version can hold.`);
    }

    const store = Js5Store.open(options.sourceCacheDir);
    const crc = store.replaceGroup(ITEM_INDEX, ITEM_GROUP, files, version, 1);

    mkdirSync(builtCacheDir, { recursive: true });
    // Files beside the cache (file names, map keys) come along; the cache files themselves are written fresh.
    cpSync(options.sourceCacheDir, builtCacheDir, {
        recursive: true,
        filter: source => !CACHE_FILE.test(source.split(/[\\/]/).pop() ?? ''),
    });
    store.write(builtCacheDir);
    const written: BuildStamp = { hash, version, crc, itemCount };
    writeFileSync(join(builtCacheDir, BUILD_STAMP_FILE), `${JSON.stringify(written, null, 4)}\n`);

    if (registry.hash.items !== hash) {
        registry.setBuild('items', version, hash);
    }
    logger.info(`Built the item cache: ${itemCount} ids, group version ${version}, into ${builtCacheDir}.`);
    return { changed: true, version, hash, crc, itemCount };
};

/**
 * The CRC of every index's reference table in a cache, by index: what the update server's CRC table lists and what
 * a client sends at login for the cache it holds (its `crc8` per archive).
 */
export const referenceTableCrcs = (cacheDir: string): number[] => {
    const store = Js5Store.open(cacheDir);
    const crcs: number[] = [];
    for (let index = 0; index < 255; index++) {
        const stored = store.read(255, index);
        if (!stored) {
            break;
        }
        crcs.push(containerCrc(stored, false) | 0);
    }
    return crcs;
};
