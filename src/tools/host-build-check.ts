import 'source-map-support/register';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { canonRoot } from '@engine/config/canon-root';
import { setupConfig } from '@server/game/game-server';

/**
 * `printf '%s' "$host_config" | node dist/tools/host-build-check.js --config - [--soundbank <local SF2>] [--keep <dir>] [--write]`:
 * whether the deployed server, whose registries are read-only, can build its cache from this checkout. It builds the
 * cache here as that server would (its mods, sequence format, client minimums and soundbank, everything else this
 * checkout's), with the registries read-only, and refuses when a group's build is not one the registries record: the
 * host would refuse it too and never start. deploy/host/deploy.sh runs it before syncing anything.
 *
 * With --keep the cache it built stays, for the deploy to ship: the host uses it when all it was made from is the same there
 * (build-stamp), and builds its own otherwise.
 *
 * With --write it is the fix: the same build with writable registries, which records the builds; commit
 * data/config's registries after.
 *
 * The host's config holds the server's private key: only the settings that shape the build are taken from it, and
 * only they are written, to a temporary config.
 */

/** The host's settings that shape the cache build: nothing else of its config is read or written. */
export interface HostBuildSettings {
    mods?: unknown;
    sequenceFormat?: '435' | 'newer';
    minimumClientVersion?: number;
    minimumClientRelease?: number;
    soundbankPath?: string;
}

/**
 * A config that builds as the host does, from this checkout: the host's build settings, this checkout's data, mods,
 * caches and a build directory of its own. The host's soundbank becomes `localSoundbank` when one is given (the
 * host's path is the host's), and none otherwise; the soundbank is no registry's build.
 */
export const hostBuildConfig = (
    host: Record<string, unknown>,
    local: { repo: string; builtCacheDir: string; localSoundbank?: string },
): Record<string, unknown> => {
    const settings: HostBuildSettings = host;
    return {
        ...(settings.mods !== undefined ? { mods: settings.mods } : {}),
        ...(settings.sequenceFormat ? { sequenceFormat: settings.sequenceFormat } : {}),
        ...(settings.minimumClientVersion !== undefined ? { minimumClientVersion: settings.minimumClientVersion } : {}),
        ...(settings.minimumClientRelease !== undefined ? { minimumClientRelease: settings.minimumClientRelease } : {}),
        ...(settings.soundbankPath && local.localSoundbank ? { soundbankPath: local.localSoundbank } : {}),
        cacheDir: join(local.repo, 'cache'),
        dataDir: join(local.repo, 'data'),
        modsDir: join(local.repo, 'mods'),
        modsLockPath: join(local.repo, 'mods.lock.json'),
        modsCacheDir: join(local.repo, '.cache', 'mods'),
        builtCacheDir: local.builtCacheDir,
    };
};

/** The command that records the host's builds, for a refusal to print. */
export const WRITE_COMMAND =
    'ssh $RUNEJS_HOST "cat \'$RUNEJS_HOST_DIR/config/server-config.json\'" | node dist/tools/host-build-check.js --config - --soundbank <local SF2> --write';

/**
 * Builds the cache with the host's settings. Read-only unless `write`: the registries then refuse a build they do
 * not record, as the host's do. The canon (its live numbers and layers) is read from a copy, so a
 * read-only build never writes it.
 * @returns null when the build is recorded (or, with `write`, now is), else why not.
 */
export const checkHostBuild = async (
    host: Record<string, unknown>,
    options: { repo: string; localSoundbank?: string; write?: boolean; keep?: string },
): Promise<string | null> => {
    const work = mkdtempSync(join(tmpdir(), 'runejs-host-build-'));
    const env = { readonly: process.env.RUNEJS_REGISTRY_READONLY, canon: process.env.RUNEJS_DYNAMIC_QUESTS };
    try {
        const configDir = join(work, 'config');
        mkdirSync(configDir);
        const config = hostBuildConfig(host, {
            repo: options.repo,
            builtCacheDir: options.keep ?? join(work, 'build'),
            localSoundbank: options.localSoundbank,
        });
        writeFileSync(join(configDir, 'server-config.json'), JSON.stringify(config, null, 4));
        writeFileSync(join(configDir, 'file-names.properties'), readFileSync(join(options.repo, 'config', 'file-names.properties')));
        // The canon as this checkout has it (live numbers, the registries' live layers), in a copy: a read-only build may
        // record a move there
        const canon = join(work, 'canon');
        if (existsSync(canonRoot())) {
            cpSync(canonRoot(), canon, { recursive: true });
        } else {
            mkdirSync(canon);
        }
        process.env.RUNEJS_DYNAMIC_QUESTS = canon;
        if (options.write) {
            delete process.env.RUNEJS_REGISTRY_READONLY;
        } else {
            process.env.RUNEJS_REGISTRY_READONLY = '1';
        }
        try {
            return (await setupConfig(configDir)) ? null : 'The server config could not be loaded.';
        } catch (error) {
            return (error as Error).message;
        }
    } finally {
        restore('RUNEJS_REGISTRY_READONLY', env.readonly);
        restore('RUNEJS_DYNAMIC_QUESTS', env.canon);
        rmSync(work, { recursive: true, force: true });
    }
};

const restore = (name: string, value: string | undefined): void => {
    if (value === undefined) {
        delete process.env[name];
    } else {
        process.env[name] = value;
    }
};

const argument = (name: string): string | undefined => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : undefined;
};

const main = async (): Promise<void> => {
    const source = argument('--config');
    if (!source) {
        console.error(
            'Usage: node dist/tools/host-build-check.js --config <server-config.json | -> [--soundbank <local SF2>] [--keep <dir>] [--write]',
        );
        process.exit(2);
    }
    const host = JSON.parse(readFileSync(source === '-' ? 0 : source, 'utf8'));
    const soundbank = argument('--soundbank');
    const write = process.argv.includes('--write');
    const keep = argument('--keep');
    const problem = await checkHostBuild(host, {
        repo: resolve(__dirname, '..', '..'),
        localSoundbank: soundbank && existsSync(soundbank) ? resolve(soundbank) : undefined,
        write,
        keep: keep && resolve(keep),
    });
    if (problem) {
        console.error(`The host cannot build its cache from this checkout: ${problem}`);
        if (!write) {
            console.error(
                `Record its builds with a writable build at its settings, then commit data/config's registries:\n  ${WRITE_COMMAND}`,
            );
        }
        process.exit(1);
    }
    console.log(
        write ? "Built with the host's settings; commit data/config's registries if they changed." : "The host's builds are all recorded.",
    );
    process.exit(0);
};

if (require.main === module) {
    main().catch(error => {
        console.error(error);
        process.exit(1);
    });
}
