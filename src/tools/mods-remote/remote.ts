import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { COMMIT_PATTERN, type RemoteMod, fetchedModDir } from '@engine/mods/sources';

/**
 * Remote mods at build time (mods/README.md, Remote mods): fetching a locked commit into `.cache/mods/<namespace>/<commit>/`,
 * and moving a lock to what its ref names now. Git runs with the machine's own credentials (ssh keys, a credential
 * helper) and never prompts.
 */

/** Why a remote mod could not be fetched, updated or trusted. */
export class RemoteModError extends Error {}

const git = (args: string[], cwd?: string): string => {
    try {
        return execFileSync('git', args, {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            // Never wait on a password prompt: a build that cannot fetch says so and stops
            env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        }).trim();
    } catch (error) {
        const stderr = String((error as { stderr?: unknown }).stderr ?? '').trim();
        throw new RemoteModError(`git ${args.join(' ')}: ${stderr || (error as Error).message}`);
    }
};

/**
 * Why a checkout is not exactly the locked commit, or null when it is: HEAD at the commit, and nothing changed,
 * added or removed beside what the commit holds.
 */
export const checkoutProblem = (dir: string, commit: string): string | null => {
    let head: string;
    try {
        head = git(['rev-parse', 'HEAD'], dir);
    } catch {
        return `${dir} is not a git checkout`;
    }
    if (head !== commit) {
        return `${dir} is at ${head}, not the locked ${commit}`;
    }
    const changes = git(['status', '--porcelain', '--untracked-files=all'], dir);
    return changes ? `${dir} has changes beside the locked commit:\n${changes}` : null;
};

/**
 * Fetches a remote mod's locked commit, unless it is fetched already: a shallow fetch of exactly that sha, then the
 * whole history of its ref when the server will not hand out a commit by sha alone. The checkout is made beside its
 * place and moved there only once it is proved to be the commit and clean, so a fetched folder is never half-made.
 * With `offline`, nothing is fetched: a commit not already fetched is an error.
 * @returns the checkout's folder.
 */
export const fetchMod = (namespace: string, remote: RemoteMod, modsCacheDir: string, offline = false): string => {
    const dir = fetchedModDir(modsCacheDir, namespace, remote.commit);
    if (existsSync(dir)) {
        const problem = checkoutProblem(dir, remote.commit);
        if (problem) {
            throw new RemoteModError(`${namespace}: ${problem}. Remove ${dir} and fetch again.`);
        }
        return dir;
    }
    if (offline) {
        throw new RemoteModError(`${namespace} ${remote.commit} is not in ${modsCacheDir}, and this build is offline.`);
    }

    const partial = `${dir}.partial-${process.pid}`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    try {
        git(['init', '--quiet'], partial);
        try {
            git(['fetch', '--quiet', '--depth', '1', '--no-tags', remote.git, remote.commit], partial);
        } catch (bySha) {
            if (!remote.ref) {
                throw bySha;
            }
            // A server that only hands out what a ref names: fetch the ref's history and look for the commit in it
            git(['fetch', '--quiet', '--no-tags', remote.git, remote.ref], partial);
        }
        try {
            git(['cat-file', '-e', `${remote.commit}^{commit}`], partial);
        } catch {
            throw new RemoteModError(`${remote.git} has no commit ${remote.commit}${remote.ref ? ` on ${remote.ref}` : ''}`);
        }
        git(['-c', 'advice.detachedHead=false', 'checkout', '--quiet', '--detach', remote.commit], partial);
        const problem = checkoutProblem(partial, remote.commit);
        if (problem) {
            throw new RemoteModError(problem);
        }
        mkdirSync(dirname(dir), { recursive: true });
        renameSync(partial, dir);
        return dir;
    } catch (error) {
        rmSync(partial, { recursive: true, force: true });
        const message = error instanceof Error ? error.message : String(error);
        throw new RemoteModError(`${namespace}: cannot fetch ${remote.commit} from ${remote.git}: ${message}`);
    }
};

/**
 * The commit a branch or tag names on the remote now (an annotated tag's commit, not the tag object). A ref that
 * names nothing, or a branch and a tag of one name that disagree, is an error.
 */
export const resolveRef = (url: string, ref: string): string => {
    const lines = git(['ls-remote', url, ref, `${ref}^{}`])
        .split('\n')
        .filter(Boolean)
        .map(line => line.split('\t') as [string, string]);
    const wanted = new Set([ref, `refs/heads/${ref}`, `refs/tags/${ref}`, `${ref}^{}`, `refs/tags/${ref}^{}`]);
    const found = new Map<string, string>();
    for (const [sha, name] of lines) {
        if (wanted.has(name)) {
            // A peeled tag (^{}) is the commit; it wins over the tag object it peels
            const base = name.replace(/\^\{\}$/, '');
            if (name.endsWith('^{}') || !found.has(base)) {
                found.set(base, sha);
            }
        }
    }
    const commits = new Set(found.values());
    if (commits.size === 0) {
        throw new RemoteModError(`${url} has no branch or tag ${ref}`);
    }
    if (commits.size > 1) {
        throw new RemoteModError(
            `${ref} names more than one commit on ${url} (${[...found.keys()].join(', ')}): name the branch or tag in full`,
        );
    }
    const [commit] = commits;
    if (!COMMIT_PATTERN.test(commit)) {
        throw new RemoteModError(`${url} answered ${commit} for ${ref}, which is not a full commit sha`);
    }
    return commit;
};

/**
 * Moves a remote mod's lock in a server config file to the commit its ref names now. Nothing else in the file
 * changes but its layout, which is written as the server's configs are: four spaces.
 * @returns the old commit and the new.
 */
export const updateLock = (configPath: string, namespace: string): { from: string; to: string } => {
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as { mods?: unknown };
    const entry = (config.mods as Record<string, unknown> | undefined)?.[namespace];
    if (!entry || typeof entry !== 'object' || Array.isArray(config.mods)) {
        throw new RemoteModError(`${configPath} has no git entry for ${namespace} in its mods`);
    }
    const remote = entry as RemoteMod;
    if (!remote.ref) {
        throw new RemoteModError(`${namespace} has no ref in ${configPath} to update from: add "ref": "<branch or tag>"`);
    }
    const to = resolveRef(remote.git, remote.ref);
    const from = remote.commit;
    remote.commit = to;
    writeFileSync(configPath, `${JSON.stringify(config, null, 4)}\n`);
    return { from, to };
};
