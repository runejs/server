import { createHash } from 'crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'fs';
import { join, resolve } from 'path';

const CACHE_FILE_PATTERN = /^main_file_cache\.(dat2|idx\d+)$/;

/**
 * The cache directory the harness boots the server and the client from: `RUNEJS_CACHE_DIR` when set, otherwise
 * the server checkout's `cache/`. The override lets a test run against a cache another tool has written.
 */
export const serverCacheDir = (): string => resolve(process.env.RUNEJS_CACHE_DIR ?? 'cache');

const digest = (path: string): string => createHash('sha1').update(readFileSync(path)).digest('hex');

/**
 * Builds the client's on-disk cache from the server's.
 *
 * The 435 client and the server read the same file format, so the server's cache directory is a complete client
 * cache. Copying it means a headless client never has to download anything through the update server and never
 * touches the user's `~/.filestore_435`. A file is copied only when its content differs, so a cache directory can be
 * shared by every client process on the machine. Size alone is not enough to tell: rewriting one group of an
 * index leaves that index file the same size with different bytes.
 *
 * @returns The absolute path of the client cache directory.
 */
export const ensureClientCache = (serverCacheDir: string, clientCacheDir: string): string => {
    const files = readdirSync(serverCacheDir).filter(name => CACHE_FILE_PATTERN.test(name));
    if (files.length === 0) {
        throw new Error(`No cache files found in ${serverCacheDir}.`);
    }

    mkdirSync(clientCacheDir, { recursive: true });

    for (const name of files) {
        const source = join(serverCacheDir, name);
        const target = join(clientCacheDir, name);
        if (existsSync(target) && statSync(target).size === statSync(source).size && digest(target) === digest(source)) {
            continue;
        }

        copyFileSync(source, target);
    }
    // A cache file the server's cache does not have (an archive 13 an earlier client downloaded) would point into a
    // data file that no longer holds it: the client's cache is the server's files, and no others.
    for (const name of readdirSync(clientCacheDir).filter(name => CACHE_FILE_PATTERN.test(name) && !files.includes(name))) {
        rmSync(join(clientCacheDir, name));
    }

    return clientCacheDir;
};
