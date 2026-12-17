import { existsSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { isModNamespace } from '@engine/config/item-additions';
import { z } from 'zod';

/**
 * Where each enabled mod comes from (mods/README.md, Remote mods): a folder under `mods/`, or a git repository pinned to one
 * commit, fetched at build time into `.cache/mods/<namespace>/<commit>/` and loaded from there as an ordinary mod.
 *
 * The server config's `mods` is either today's list of namespaces (every one a local folder) or a map from namespace
 * to `"local"` or `{ git, ref, commit }`. The commit is the lock: a full 40-character sha, never a branch or a short
 * sha, so what loads is exactly what was reviewed. A remote mod's hooks are code that runs in the server: pinning it
 * to a full sha is the trust boundary, and moving the pin (`npm run mods:update`) is the decision to trust new code.
 *
 * Nothing here touches the network or runs git: the boot only finds a fetched checkout and checks that its HEAD is
 * the locked commit. Fetching is `npm run mods:fetch`, at build time (src/tools/mods-remote).
 */

/** A full commit sha, lower case hex: the only thing a lock may hold. */
export const COMMIT_PATTERN = /^[0-9a-f]{40}$/;

/** Where fetched mods live when the server config names no `modsCacheDir`. */
export const DEFAULT_MODS_CACHE_DIR = join('.cache', 'mods');

/**
 * Whether a git URL carries credentials: a user name in an http(s) URL, or a password in any URL. ssh URLs keep
 * their `git@` user. Credentials come from the machine's own git (ssh keys, a credential helper), never the config.
 */
export const urlHasCredentials = (url: string): boolean => {
    const scheme = /^([a-z][a-z0-9+.-]*):\/\/([^/@]*)@/i.exec(url);
    if (!scheme) {
        return false;
    }
    const [, protocol, userinfo] = scheme;
    return userinfo.includes(':') || /^https?$/i.test(protocol);
};

/** Whether a mod's `path` names a folder inside its repository: relative, forward slashes, no `.` or `..` steps. */
export const isInsideRepository = (path: string): boolean =>
    path.length > 0 &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    path.split('/').every(step => step !== '' && step !== '.' && step !== '..');

export const RemoteModSchema = z
    .object({
        git: z
            .string()
            .min(1)
            .refine(url => !urlHasCredentials(url), {
                message: 'no user name or token in the URL: use an ssh URL, or a git credential helper for https',
            }),
        /** The branch or tag the commit was taken from: what `npm run mods:update` follows. Informational otherwise. */
        ref: z.string().min(1).optional(),
        /** The lock: the full sha that loads, whatever the ref says now. */
        commit: z.string().regex(COMMIT_PATTERN, 'the commit is the lock: a full 40-character sha, as git rev-parse prints it'),
        /** The mod's folder inside the repository, when it is not the repository's root: `mods/gwd`. */
        path: z
            .string()
            .refine(isInsideRepository, { message: 'a folder inside the repository, as mods/gwd: relative, without ..' })
            .optional(),
        /** Load the local `mods/<namespace>/` folder instead, for working on the mod; the lock stays as it is. */
        'local-override': z.boolean().optional(),
    })
    .strict();

export type RemoteMod = z.infer<typeof RemoteModSchema>;

const LocalModsSchema = z.array(z.string().refine(isModNamespace, { message: 'a mod namespace' }));

const ModsMapSchema = z.record(
    z.string().refine(isModNamespace, { message: 'a mod namespace' }),
    z.union([z.literal('local'), RemoteModSchema], {
        message: 'a mod is "local" or { "git": "<url>", "ref": "<branch or tag>", "commit": "<full sha>" }',
    }),
);

export const ModsConfigSchema = z.union([LocalModsSchema, ModsMapSchema]);

export type ModsConfig = z.infer<typeof ModsConfigSchema>;

/** The mods the server config enables, and where each comes from, or why the config is wrong. */
export interface ModSources {
    /** The namespaces that load; unset when the config names none (every local folder loads). */
    enabled?: string[];
    /** The remote mods, by namespace. */
    remote: Record<string, RemoteMod>;
    problems: string[];
}

/** Reads the server config's `mods`, every problem at once. */
export const parseModsConfig = (raw: unknown): ModSources => {
    if (raw === undefined) {
        return { remote: {}, problems: [] };
    }
    // By shape first, so a problem names the entry it is in rather than the whole list
    const parsed = Array.isArray(raw) ? LocalModsSchema.safeParse(raw) : ModsMapSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            remote: {},
            problems: parsed.error.issues.map(issue => `the server config's mods.${issue.path.join('.') || '(root)'}: ${issue.message}`),
        };
    }
    const mods = parsed.data;
    if (Array.isArray(mods)) {
        return { enabled: mods, remote: {}, problems: [] };
    }
    const remote = Object.fromEntries(Object.entries(mods).filter((entry): entry is [string, RemoteMod] => entry[1] !== 'local'));
    return { enabled: Object.keys(mods), remote, problems: [] };
};

/** Where a remote mod's commit is fetched to. */
export const fetchedModDir = (modsCacheDir: string, namespace: string, commit: string): string => join(modsCacheDir, namespace, commit);

const isDirectory = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

/**
 * The commit a checkout's HEAD names, read from its `.git` without running git (the host has none), or null when
 * it is not a checkout.
 */
export const checkoutHead = (dir: string): string | null => {
    const gitDir = join(dir, '.git');
    const headPath = join(gitDir, 'HEAD');
    if (!existsSync(headPath)) {
        return null;
    }
    const head = readFileSync(headPath, 'utf8').trim();
    const ref = /^ref: (.+)$/.exec(head);
    if (!ref) {
        return head;
    }
    const refPath = join(gitDir, ref[1]);
    return existsSync(refPath) ? readFileSync(refPath, 'utf8').trim() : null;
};

/** The enabled mods with the folder each loads from, or why one cannot be found. */
export interface LocatedMods {
    enabled?: string[];
    /** Remote mods' folders, by namespace: fetched checkouts, or the local folder of a development override. */
    dirs: Record<string, string>;
    problems: string[];
}

/**
 * Finds each remote mod's fetched checkout and checks it holds the locked commit. A local folder with a remote mod's
 * namespace is an error unless the entry says `local-override`, which loads the folder instead.
 */
export const locateMods = (sources: ModSources, modsDir: string, modsCacheDir: string): LocatedMods => {
    const problems = [...sources.problems];
    const dirs: Record<string, string> = {};
    for (const [namespace, remote] of Object.entries(sources.remote)) {
        const local = join(modsDir, namespace);
        if (remote['local-override']) {
            if (!isDirectory(local)) {
                problems.push(`${namespace} is marked local-override, but there is no ${local} to load instead of ${remote.git}`);
            }
            continue;
        }
        if (isDirectory(local)) {
            problems.push(
                `${namespace} comes from ${remote.git}, but there is also a folder ${local}: remove the folder, or mark the entry ` +
                    `"local-override": true to load the folder while working on the mod`,
            );
            continue;
        }
        const dir = fetchedModDir(modsCacheDir, namespace, remote.commit);
        const head = checkoutHead(dir);
        if (head === null) {
            problems.push(`${namespace} ${remote.commit} from ${remote.git} is not fetched to ${dir}: run npm run mods:fetch`);
        } else if (head !== remote.commit) {
            problems.push(`${namespace}: ${dir} holds ${head}, not the locked ${remote.commit}: remove it and run npm run mods:fetch`);
        } else {
            const modDir = remote.path ? join(dir, remote.path) : dir;
            if (isDirectory(modDir)) {
                dirs[namespace] = modDir;
            } else {
                problems.push(`${namespace}: ${remote.commit} from ${remote.git} has no folder ${remote.path}`);
            }
        }
    }
    return { enabled: sources.enabled, dirs, problems };
};
