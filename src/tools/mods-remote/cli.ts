import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { DEFAULT_MODS_CACHE_DIR, DEFAULT_MODS_LOCK_PATH, locateMods, parseModsConfig, readModsLock } from '@engine/mods/sources';
import { buildHooksOf } from '../mods-build';
import { RemoteModError, fetchMod, updateLock } from './remote';

/**
 * Remote mods (docs/MODS.md#remote-mods), at build time:
 *
 *   npm run mods:fetch [-- --config <file or -> --lock <file> --cache <dir> --offline --compile]
 *       fetches every git mod the server config names, at its locked commit, into the cache (`.cache/mods`), and with
 *       --compile builds their hooks into dist. A commit already fetched is checked, not fetched again, so an offline
 *       build works from the cache; with --offline nothing is ever fetched. `--config -` reads the config from stdin,
 *       so a deploy can read the host's without writing it (and its private key) to disk. Prints each mod's folder.
 *   npm run mods:update -- <namespace> [--config <file>] [--lock <file>]
 *       moves a git mod's lock to the commit its ref names now: in the server config when its map names the mod,
 *       otherwise in the committed lock (mods.lock.json). Nothing updates on its own.
 */

const ROOT = resolve(__dirname, '..', '..', '..');

const argument = (args: string[], name: string): string | undefined => {
    const index = args.indexOf(`--${name}`);
    return index === -1 ? undefined : args[index + 1];
};

const readConfig = (path: string): { mods?: unknown; modsDir?: string; modsLockPath?: string } => {
    if (path === '-') {
        return JSON.parse(readFileSync(0, 'utf8'));
    }
    // No server config is a server that names no mods: the local folders and the lock's
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
};

/** The committed lock: the checkout's own, whatever machine the config came from (the deploy reads the host's). */
const lockPath = (args: string[]): string => argument(args, 'lock') ?? join(ROOT, DEFAULT_MODS_LOCK_PATH);

const fetchAll = (args: string[]): void => {
    const config = readConfig(argument(args, 'config') ?? join(ROOT, 'config', 'server-config.json'));
    // The cache is this checkout's: what the deploy ships, whatever the config's own modsCacheDir says on its machine
    const cacheDir = resolve(argument(args, 'cache') ?? join(ROOT, DEFAULT_MODS_CACHE_DIR));
    const lock = readModsLock(lockPath(args));
    const sources = parseModsConfig(config.mods, lock.remote);
    if (lock.problems.length || sources.problems.length) {
        throw new RemoteModError([...lock.problems, ...sources.problems].join('\n'));
    }
    const offline = args.includes('--offline');
    const fetched: Record<string, string> = {};
    for (const [namespace, remote] of Object.entries(sources.remote).sort(([a], [b]) => a.localeCompare(b))) {
        if (remote['local-override']) {
            process.stderr.write(`${namespace}: local-override, the local folder loads instead of ${remote.git}\n`);
            continue;
        }
        try {
            fetched[namespace] = fetchMod(namespace, remote, cacheDir, offline);
        } catch (error) {
            // A mod the lock names only by default is left out of a build that cannot fetch it, as the boot leaves it
            if (!sources.byDefault.includes(namespace)) {
                throw error;
            }
            process.stderr.write(`${(error as Error).message}\n${namespace} is left out of this build.\n`);
            continue;
        }
        process.stdout.write(`${fetched[namespace]}\n`);
    }
    // The same checks the boot makes, against the same folders: a local folder shadowing a git mod stops the build too
    const located = locateMods(sources, resolve(ROOT, config.modsDir ?? 'mods'), cacheDir);
    if (located.problems.length) {
        throw new RemoteModError(located.problems.join('\n'));
    }
    if (args.includes('--compile')) {
        for (const [namespace, dir] of Object.entries(fetched)) {
            const remote = sources.remote[namespace];
            buildHooksOf(namespace, remote.path ? join(dir, remote.path) : dir, join(ROOT, 'dist'));
        }
    }
};

/**
 * Moves a git mod's lock: in the server config when its map names the mod, otherwise in the committed lock.
 */
const update = (args: string[]): void => {
    const valued = new Set(['--config', '--lock']);
    const namespace = args.find((arg, index) => !arg.startsWith('--') && !valued.has(args[index - 1]));
    if (!namespace) {
        throw new RemoteModError('Which mod? npm run mods:update -- <namespace>');
    }
    const configPath = argument(args, 'config') ?? join(ROOT, 'config', 'server-config.json');
    const config = readConfig(configPath);
    const inConfig =
        !!config.mods && !Array.isArray(config.mods) && typeof (config.mods as Record<string, unknown>)[namespace] === 'object';
    const path = inConfig ? configPath : lockPath(args);
    const { from, to } = updateLock(path, namespace);
    process.stdout.write(
        from === to ? `${namespace} is already at ${to}.\n` : `${namespace}: ${from} -> ${to} in ${path}. Run npm run mods:fetch.\n`,
    );
};

if (require.main === module) {
    const [command, ...args] = process.argv.slice(2);
    try {
        if (command === 'fetch') {
            fetchAll(args);
        } else if (command === 'update') {
            update(args);
        } else {
            throw new RemoteModError(
                'Usage: mods-remote fetch [--config <file|->] [--lock <file>] [--cache <dir>] [--offline] [--compile] | update <namespace> [--config <file>] [--lock <file>]',
            );
        }
    } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
    }
}
