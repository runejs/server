import { type ChildProcess, spawn } from 'child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import type { Server } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import { loadPackets } from '@engine/net/inbound-packet-handler';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import { activateGameWorld } from '@engine/world';
import { IntervalTickDriver, ManualTickDriver, type TickDriver } from '@engine/world/tick-driver';
import { World } from '@engine/world/world';
import { startAdminServer } from '@server/admin/admin-server';
import { openGatewayServer, serverConfig, setupConfig } from '@server/game/game-server';
import { freePort } from '../util/ports';
import { serverCacheDir } from '../client/client-cache';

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
    close(): Promise<void>;
}

const SERVER_ROOT = resolve('.');
const CHILD_START_TIMEOUT_MS = 20000;

/**
 * Starts a child process running one of the packaged servers against the harness config directory, and resolves
 * once it reports that it is listening.
 */
const launchPackagedServer = (name: 'login' | 'update', configDir: string, log: (line: string) => void): Promise<ChildProcess> =>
    new Promise((resolvePromise, reject) => {
        const packageName = name === 'login' ? '@runejs/login-server' : '@runejs/update-server';
        const fn = name === 'login' ? 'launchLoginServer' : 'launchUpdateServer';
        const child = spawn(process.execPath, ['-e', `require('${packageName}').${fn}(${JSON.stringify(configDir)})`], {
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
    const config = {
        ...baseConfig,
        configDir,
        cacheDir: serverCacheDir(),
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
    };
    writeFileSync(join(configDir, 'server-config.json'), JSON.stringify(config, null, 4));
    copyFileSync(join(SERVER_ROOT, 'config', 'file-names.properties'), join(configDir, 'file-names.properties'));

    const [loginServer, updateServer] = await Promise.all([
        launchPackagedServer('login', configDir, log),
        launchPackagedServer('update', configDir, log),
    ]);

    let gateway: Server | null = null;
    try {
        if (!(await setupConfig(configDir))) {
            throw new Error('The harness server configuration could not be loaded.');
        }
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
            close: async () => {
                world.shutdown();
                unseedRandom();
                await Promise.all([
                    new Promise<void>(resolvePromise => gateway!.close(() => resolvePromise())),
                    admin ? new Promise<void>(resolvePromise => admin.close(() => resolvePromise())) : Promise.resolve(),
                    stopChild(loginServer),
                    stopChild(updateServer),
                ]);
            },
        };
    } catch (error) {
        gateway?.close();
        await Promise.all([stopChild(loginServer), stopChild(updateServer)]);
        throw error;
    }
};
