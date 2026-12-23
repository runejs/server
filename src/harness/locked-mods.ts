import { join, resolve } from 'path';
import { DEFAULT_MODS_CACHE_DIR, DEFAULT_MODS_LOCK_PATH, readModsLock } from '@engine/mods/sources';
import { fetchMod } from '../tools/mods-remote/remote';
import { noteMissing } from './scene-needs';

/**
 * A git mod the committed lock pins (mods.lock.json, docs/MODS.md#remote-mods), for a scene or test that needs its
 * files: its checkout in `.cache/mods`, fetched when the network is there and taken from the cache when it is not.
 * When neither works the answer says why, so the caller can skip and say so rather than fail.
 */
export type LockedMod = { dir: string; commit: string } | { why: string };

export const lockedMod = (namespace: string): LockedMod => {
    const root = resolve('.');
    const lock = readModsLock(join(root, DEFAULT_MODS_LOCK_PATH));
    const remote = lock.remote[namespace];
    if (!remote) {
        return { why: `the lock names no ${namespace}${lock.problems.length ? ` (${lock.problems.join('; ')})` : ''}` };
    }
    try {
        const checkout = fetchMod(namespace, remote, join(root, DEFAULT_MODS_CACHE_DIR));
        return { dir: remote.path ? join(checkout, remote.path) : checkout, commit: remote.commit };
    } catch (error) {
        return { why: `${namespace} ${remote.commit} could not be fetched or found in the cache: ${(error as Error).message}` };
    }
};

/**
 * `describe` when the locked mod is at hand, `describe.skip` (saying why, once) when it is not.
 */
export const describeWithLockedMod = (namespace: string, mod: LockedMod): jest.Describe => {
    if ('dir' in mod) {
        return describe;
    }
    console.warn(`Skipping the scenes that need the ${namespace} mod: ${mod.why}`);
    noteMissing(`the ${namespace} mod (${mod.why})`);
    return describe.skip;
};
