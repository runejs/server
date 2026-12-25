import type { ChildProcess } from 'child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import type { ModsConfig } from '@engine/mods/sources';

import { itemSpawns, npcSpawns } from '@engine/config/config-handler';
import { loadPackets } from '@engine/net/inbound-packet-handler';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import { activateGameWorld } from '@engine/world';
import { IntervalTickDriver, ManualTickDriver, type TickDriver } from '@engine/world/tick-driver';
import { World } from '@engine/world/world';
import { logger } from '@runejs/common';
import { startAdminServer } from '@server/admin/admin-server';
import { openGatewayServer, serverConfig, setupConfig } from '@server/game/game-server';
import { type LoginServerConfig, launchLoginServer } from '@server/login/login-server';
import { launchUpdateServer } from '@server/update/update-server';
import { listenForBrokenText } from '../broken-text';
import { serverCacheDir } from '../client/client-cache';
import { portOf } from '../util/ports';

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
    /**
     * Folders of data/config/npc-spawns whose spawns the world leaves out (DEFAULT_LEFT_OUT_NPC_SPAWNS unless given):
     * a scene of one mechanic on quiet ground does without the map's imported crowd. [] spawns everything, as the
     * server does.
     */
    leaveOutNpcSpawns?: string[];
    /**
     * Folders of data/config/item-spawns whose ground items the world leaves out (DEFAULT_LEFT_OUT_ITEM_SPAWNS unless
     * given). [] spawns everything, as the server does.
     */
    leaveOutItemSpawns?: string[];
}

/**
 * The spawns a scene leaves out unless it asks for them: those the world's spawn import wrote (npm run npcs:spawns),
 * thousands across the map, which a scene of one mechanic would trip over (an aggressive goblin joining a duel, a man
 * on the tile it clicks).
 */
export const DEFAULT_LEFT_OUT_NPC_SPAWNS = ['imported'];

/**
 * The ground items a scene leaves out unless it asks for them: those the world's item import wrote (npm run
 * items:spawns), a pile on many a tile a scene clicks or drops on.
 */
export const DEFAULT_LEFT_OUT_ITEM_SPAWNS = ['imported'];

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

/** The world's folder goes with it, unless RUNEJS_HARNESS_KEEP=1 asks for it to be left for inspection. */
const removeWorkDir = (workDir: string): void => {
    if (process.env.RUNEJS_HARNESS_KEEP !== '1') {
        rmSync(workDir, { recursive: true, force: true, maxRetries: 3 });
    }
};

/**
 * Boots a complete game server for one scene: the world in this process under a manual tick driver and a seeded
 * RNG, the gateway, login and update servers in this process too, each on a free port of its own.
 *
 * Nothing here reads or writes the checked-in configuration or the real player saves. Everything lives in a
 * temporary directory, which `close()` removes, as does a boot that fails (see {@link removeWorkDir}).
 */
export const bootHarnessWorld = async (options: HarnessWorldOptions): Promise<HarnessWorld> => {
    const workDir = mkdtempSync(join(tmpdir(), 'runejs-harness-'));
    try {
        const world = await bootIn(workDir, options);
        return {
            ...world,
            close: async () => {
                try {
                    await world.close();
                } finally {
                    removeWorkDir(workDir);
                }
            },
        };
    } catch (error) {
        removeWorkDir(workDir);
        throw error;
    }
};

const bootIn = async (workDir: string, options: HarnessWorldOptions): Promise<HarnessWorld> => {
    const configDir = join(workDir, 'config');
    const saveDir = join(workDir, 'saves');
    mkdirSync(configDir);
    mkdirSync(saveDir);

    const baseConfig = JSON.parse(readFileSync(join(SERVER_ROOT, 'config', 'server-config.example.json'), 'utf8'));
    const builtCacheDir = resolve(options.builtCacheDir ?? join(SERVER_ROOT, '.harness', 'build'));
    const config = {
        ...baseConfig,
        configDir,
        cacheDir: serverCacheDir(),
        builtCacheDir,
        dataDir: resolve(options.dataDir ?? join(SERVER_ROOT, 'data')),
        host: '127.0.0.1',
        // Each server takes a port of its own as it opens (portOf)
        port: 0,
        loginServerHost: '127.0.0.1',
        loginServerPort: 0,
        updateServerHost: '127.0.0.1',
        updateServerPort: 0,
        playerSavePath: saveDir,
        checkCredentials: true,
        showWelcome: false,
        newPlayerStart: 'demo',
        // A scene has the visitors it asks for (src/plugins/random-events), and no others
        randomEvents: false,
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

    // Spawns the scene does without, taken out of the loaded config before the world spawns anything
    const leftOut = options.leaveOutNpcSpawns ?? DEFAULT_LEFT_OUT_NPC_SPAWNS;
    const kept = npcSpawns.filter(spawn => !leftOut.some(folder => spawn.source?.startsWith(`${folder}/`)));
    npcSpawns.splice(0, npcSpawns.length, ...kept);
    const itemsLeftOut = options.leaveOutItemSpawns ?? DEFAULT_LEFT_OUT_ITEM_SPAWNS;
    const itemsKept = itemSpawns.filter(spawn => !itemsLeftOut.some(folder => spawn.source?.startsWith(`${folder}/`)));
    itemSpawns.splice(0, itemSpawns.length, ...itemsKept);

    // The login server reads the game's live config at each login: a scene may set minimumClientRelease after the build
    const loginServer = launchLoginServer({
        host: '127.0.0.1',
        port: 0,
        config: () => serverConfig as unknown as LoginServerConfig,
    });
    // The gateway reads where the other two are at each connection
    serverConfig.loginServerPort = await portOf(loginServer);
    const stopLoginServer = () => new Promise<void>(resolvePromise => loginServer.close(() => resolvePromise()));
    // The update server is the server's own module, so it runs in this process against the cache just built.
    const { server: updateServer } = launchUpdateServer(configDir);
    serverConfig.updateServerPort = await portOf(updateServer);
    const stopUpdateServer = () => new Promise<void>(resolvePromise => updateServer.close(() => resolvePromise()));

    let gateway: Server | null = null;
    try {
        await loadPackets();
        seedRandom(options.seed);

        const manual = options.clock !== 'realtime' ? new ManualTickDriver() : null;
        // A world stepped by hand gives a tick's error to whoever stepped it. One on its own timer carries on past it, as
        // the live server does: the error is kept, and closing the world gives it, so the test still fails.
        const failedTicks: unknown[] = [];
        const tickDriver: TickDriver = manual ?? new IntervalTickDriver(World.TICK_LENGTH, undefined, error => failedTicks.push(error));
        const world = await activateGameWorld(tickDriver);
        gateway = openGatewayServer(serverConfig.host, 0);
        const gamePort = await portOf(gateway);
        serverConfig.port = gamePort;

        const admin = options.admin ? await startAdminServer(0) : null;
        const adminPort = admin && (await portOf(admin));
        // The servers' own lines say port 0
        logger.info(
            `This world's ports: game ${gamePort}, login ${serverConfig.loginServerPort}, update ${serverConfig.updateServerPort}${adminPort ? `, admin ${adminPort}` : ''}.`,
        );
        const stopListening = listenForBrokenText(() => world.currentTick);

        return {
            world,
            tickDriver: manual,
            gamePort,
            adminPort,
            workDir,
            saveDir,
            builtCacheDir,
            close: async () => {
                stopListening();
                world.shutdown();
                unseedRandom();
                await Promise.all([
                    new Promise<void>(resolvePromise => gateway!.close(() => resolvePromise())),
                    admin ? new Promise<void>(resolvePromise => admin.close(() => resolvePromise())) : Promise.resolve(),
                    stopLoginServer(),
                    stopUpdateServer(),
                ]);
                if (failedTicks.length !== 0) {
                    throw failedTicks[0];
                }
            },
        };
    } catch (error) {
        gateway?.close();
        await Promise.all([stopLoginServer(), stopUpdateServer()]);
        throw error;
    }
};
