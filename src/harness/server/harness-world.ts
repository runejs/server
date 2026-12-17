import { type ChildProcess, spawn } from 'child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import type { Server } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import type { ModsConfig } from '@engine/mods/sources';

import { loadPackets } from '@engine/net/inbound-packet-handler';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import { activateGameWorld } from '@engine/world';
import { IntervalTickDriver, ManualTickDriver, type TickDriver } from '@engine/world/tick-driver';
import { World } from '@engine/world/world';
import { startAdminServer } from '@server/admin/admin-server';
import { openGatewayServer, serverConfig, setupConfig } from '@server/game/game-server';
import { launchUpdateServer } from '@server/update/update-server';
import { serverCacheDir } from '../client/client-cache';
import { freePort } from '../util/ports';

export interface HarnessWorldOptions {
    /**
     * Seed for every gameplay roll in this world.
     */
    seed: number;
    /**
     * `manual` (the default) ticks only when the harness says so; `realtime` ticks on the normal 600 ms timer, the
     * way a server a person plays on does.
     */
    clock?: 'manual' | 'realtime';
    /**
     * Also open the privileged admin channel on a free loopback port.
     */
    admin?: boolean;
    /**
     * Where the login and update servers' output goes. Defaults to being discarded.
     */
    log?: (line: string) => void;
    /**
     * The server's data directory. Defaults to the checkout's `data/`; a test that changes items points this at a
     * copy, so the checked-in files and registry are never written.
     */
    dataDir?: string;
    /**
     * Where the cache built from config goes. Defaults to `.harness/build`, shared by every scene, since an
     * unchanged config rebuilds nothing.
     */
    builtCacheDir?: string;
    /**
     * The server config's `modsDir`: a folder of mods to load. Unset: the checkout's `mods/` (promises, the Mordred theme). A world
     * with mods that add items should also have a `dataDir` and a `builtCacheDir` of its own.
     */
    modsDir?: string;
    /**
     * The server config's `mods`: which mods load and where from, git mods pinned to a commit included
     * (docs/MODS.md#remote-mods). A git mod must be fetched to `modsCacheDir` before the world boots, as the build would.
     */
    mods?: ModsConfig;
    /** The server config's `modsCacheDir`: where git mods are fetched to. */
    modsCacheDir?: string;
    /**
     * The server config's `soundbankPath`: the SF2 the cache build serves as archive 13. Unset: no archive 13. Give
     * such a world a `builtCacheDir` of its own, so the shared build keeps no soundbank.
     */
    soundbankPath?: string;
    /**
     * The format the server builds the sequences' group in (its config's `sequenceFormat`): 'newer' needs a client
     * whose release reads it (feature bit 2), and a `builtCacheDir` of the scene's own.
     */
    sequenceFormat?: '435' | 'newer';
}

export interface HarnessWorld {
    readonly world: World;
    /**
     * Present only for a manual clock.
     */
    readonly tickDriver: ManualTickDriver | null;
    readonly gamePort: number;
    /**
     * Present only when the admin channel was requested.
     */
    readonly adminPort: number | null;
    readonly workDir: string;
    readonly saveDir: string;
    /** The cache the update server serves and the client is given. */
    readonly builtCacheDir: string;
    close(): Promise<void>;
}

const SERVER_ROOT = resolve('.');
const CHILD_START_TIMEOUT_MS = 20000;

/**
 * Starts a child process running one of the packaged servers against the harness config directory, and resolves
 * once it reports that it is listening.
 */
const launchPackagedServer = (name: 'login', configDir: string, log: (line: string) => void): Promise<ChildProcess> =>
    new Promise((resolvePromise, reject) => {
        const child = spawn(process.execPath, ['-e', `require('@runejs/login-server').launchLoginServer(${JSON.stringify(configDir)})`], {
            cwd: SERVER_ROOT,
            stdio: ['ignore', 'pipe', 'pipe'],
        });

        dieWithParent(child);

        const timer = setTimeout(() => {
            child.kill();
            reject(new Error(`The ${name} server did not start within ${CHILD_START_TIMEOUT_MS} ms.`));
        }, CHILD_START_TIMEOUT_MS);

        const watch = (chunk: Buffer) => {
            const text = chunk.toString();
            text.split('\n')
                .filter(line => line.length > 0)
                .forEach(log);
            if (text.includes('listening @')) {
                clearTimeout(timer);
                resolvePromise(child);
            }
        };
        child.stdout!.on('data', watch);
        child.stderr!.on('data', watch);
        child.on('exit', code => {
            clearTimeout(timer);
            reject(new Error(`The ${name} server exited with code ${code}.`));
        });
    });

/**
 * A child that outlives this process would keep its ports and never be found again, so it goes down with us even
 * when nobody gets to call close(), such as when an MCP host restarts the server.
 */
export const dieWithParent = (child: ChildProcess): void => {
    const kill = () => {
        if (child.exitCode === null) {
            child.kill('SIGKILL');
        }
    };
    process.once('exit', kill);
    child.once('exit', () => process.off('exit', kill));
};

const stopChild = (child: ChildProcess): Promise<void> =>
    new Promise(resolvePromise => {
        if (child.exitCode !== null) {
            resolvePromise();
            return;
        }
        child.once('exit', () => resolvePromise());
        child.kill();
    });

/**
 * Boots a complete game server for one scene: the world in this process under a manual tick driver and a seeded
 * RNG, the gateway on a free port, and the login and update servers as child processes on free ports of their own.
 *
 * Nothing here reads or writes the checked-in configuration or the real player saves. Everything lives in a
 * temporary directory that `close()` leaves behind for inspection.
 */
export const bootHarnessWorld = async (options: HarnessWorldOptions): Promise<HarnessWorld> => {
    const log = options.log ?? (() => undefined);
    const workDir = mkdtempSync(join(tmpdir(), 'runejs-harness-'));
    const configDir = join(workDir, 'config');
    const saveDir = join(workDir, 'saves');
    mkdirSync(configDir);
    mkdirSync(saveDir);

    const [gamePort, loginPort, updatePort] = await Promise.all([freePort(), freePort(), freePort()]);

    const baseConfig = JSON.parse(readFileSync(join(SERVER_ROOT, 'config', 'server-config.example.json'), 'utf8'));
    const builtCacheDir = resolve(options.builtCacheDir ?? join(SERVER_ROOT, '.harness', 'build'));
    const config = {
        ...baseConfig,
        configDir,
        cacheDir: serverCacheDir(),
        builtCacheDir,
        dataDir: resolve(options.dataDir ?? join(SERVER_ROOT, 'data')),
        host: '127.0.0.1',
        port: gamePort,
        loginServerHost: '127.0.0.1',
        loginServerPort: loginPort,
        updateServerHost: '127.0.0.1',
        updateServerPort: updatePort,
        playerSavePath: saveDir,
        checkCredentials: true,
        showWelcome: false,
        tutorialEnabled: false,
        ...(options.modsDir ? { modsDir: resolve(options.modsDir) } : {}),
        ...(options.mods ? { mods: options.mods } : {}),
        ...(options.modsCacheDir ? { modsCacheDir: resolve(options.modsCacheDir) } : {}),
        // A world with mods of its own is another server: the checkout's committed lock of git mods is not its
        modsLockPath: options.modsDir ? '' : join(SERVER_ROOT, 'mods.lock.json'),
        ...(options.soundbankPath ? { soundbankPath: resolve(options.soundbankPath) } : {}),
        ...(options.sequenceFormat ? { sequenceFormat: options.sequenceFormat } : {}),
    };
    writeFileSync(join(configDir, 'server-config.json'), JSON.stringify(config, null, 4));
    copyFileSync(join(SERVER_ROOT, 'config', 'file-names.properties'), join(configDir, 'file-names.properties'));

    // Loading the configuration builds the cache; the update server serves it, so it starts afterwards.
    if (!(await setupConfig(configDir))) {
        throw new Error('The harness server configuration could not be loaded.');
    }

    const loginServer = await launchPackagedServer('login', configDir, log);
    // The update server is the server's own module, so it runs in this process against the cache just built.
    const { server: updateServer } = launchUpdateServer(configDir);
    const stopUpdateServer = () => new Promise<void>(resolvePromise => updateServer.close(() => resolvePromise()));

    let gateway: Server | null = null;
    try {
        await loadPackets();
        seedRandom(options.seed);

        const manual = options.clock !== 'realtime' ? new ManualTickDriver() : null;
        const tickDriver: TickDriver = manual ?? new IntervalTickDriver(World.TICK_LENGTH);
        const world = await activateGameWorld(tickDriver);
        gateway = openGatewayServer(serverConfig.host, serverConfig.port);

        const adminPort = options.admin ? await freePort() : null;
        const admin = adminPort !== null ? await startAdminServer(adminPort) : null;

        return {
            world,
            tickDriver: manual,
            gamePort,
            adminPort,
            workDir,
            saveDir,
            builtCacheDir,
            close: async () => {
                world.shutdown();
                unseedRandom();
                await Promise.all([
                    new Promise<void>(resolvePromise => gateway!.close(() => resolvePromise())),
                    admin ? new Promise<void>(resolvePromise => admin.close(() => resolvePromise())) : Promise.resolve(),
                    stopChild(loginServer),
                    stopUpdateServer(),
                ]);
            },
        };
    } catch (error) {
        gateway?.close();
        await Promise.all([stopChild(loginServer), stopUpdateServer()]);
        throw error;
    }
};
