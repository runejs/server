/**
 * What a scene needs beside the harness's own client: a client with some feature, or a file no repository holds. Each is
 * named by a variable, and a scene without it is skipped. A file whose tests are all skipped fails, naming what it wants
 * (patient-environment.ts): jest itself calls it passed, and suites counted such files as green for days.
 */

/** Variables that name a client with some feature. Today's client has them all, so they follow RUNEJS_CLIENT_DIR. */
const FEATURE_CLIENTS = [
    'RUNEJS_DEFINITIONS_CLIENT_DIR',
    'RUNEJS_PROJECTILE_CLIENT_DIR',
    'RUNEJS_BLIT_TRACE_CLIENT_DIR',
    'RUNEJS_MUSIC_CLIENT_DIR',
    'RUNEJS_SOUNDBANK_CLIENT_DIR',
];

/** Gives each feature's client that is not named itself the client every scene runs on, when that one is named. */
export const followClient = (env: NodeJS.ProcessEnv): void => {
    for (const name of FEATURE_CLIENTS) {
        env[name] ||= env.RUNEJS_CLIENT_DIR || undefined;
        if (!env[name]) {
            delete env[name];
        }
    }
};

/** Where a test file notes what its skipped scenes want, for the environment it runs in to read. */
export const MISSING = 'runejsScenesMissing';

export const noteMissing = (want: string): void => {
    const noted = globalThis as unknown as Record<string, string[] | undefined>;
    noted[MISSING] = [...new Set([...(noted[MISSING] ?? []), want])];
};

/** `describe` when every one of these variables is set, `describe.skip` when one is not, or is 0. */
export const describeNeeding = (...names: string[]): jest.Describe => {
    const missing = names.filter(name => !process.env[name] || process.env[name] === '0');
    missing.forEach(noteMissing);
    return missing.length === 0 ? describe : describe.skip;
};

/** Why a finished file counts as failed though none of its tests did: every one was skipped. Null when it does not. */
export const allSkipped = (
    { ran, skipped }: { ran: number; skipped: number },
    { missing, env }: { missing: string[]; env: NodeJS.ProcessEnv },
): string | null => {
    if (ran > 0 || skipped === 0 || env.RUNEJS_ALLOW_SKIPPED === '1') {
        return null;
    }
    const wants = missing.length ? `It wants ${missing.join(' and ')}. ` : '';
    return `Not one of this file's ${skipped} tests ran: all were skipped. ${wants}RUNEJS_ALLOW_SKIPPED=1 lets it pass so (src/harness/README.md).`;
};
