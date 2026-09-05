import type { Server } from 'net';

import { logger } from '@runejs/common';
import { SocketServer, parseServerConfig } from '@runejs/common/net';
import { Filestore } from '@runejs/filestore';

import { buildCache } from '@engine/cache/build-cache';
import {
    itemMap,
    itemRegistry,
    loadCoreConfigurations,
    loadGameConfigurations,
    saveItemRegistryIfDirty,
    xteaRegions,
} from '@engine/config/config-handler';
import { setDataDir } from '@engine/config/data-dir';
import type { GameServerConfig } from '@server/game/game-server-config';
import { GatewayServer } from '@server/gateway/gateway-server';

/**
 * The singleton instance containing the server's active configuration settings.
 */
export let serverConfig: GameServerConfig;

/**
 * The singleton instance referencing the game's asset file store.
 */
export let filestore: Filestore;

export const DEFAULT_BUILT_CACHE_DIR = '.cache/build';

export const openGatewayServer = (host: string, port: number): Server => {
    return SocketServer.launch<GatewayServer>('Game Gateway Server', host, port, socket => new GatewayServer(socket));
};

/**
 * @param configDir Directory holding `server-config.json`. Defaults to `./config`.
 */
export async function setupConfig(configDir?: string): Promise<boolean> {
    serverConfig = parseServerConfig<GameServerConfig>(configDir ? { configDir } : undefined);

    if (!serverConfig) {
        logger.error('Unable to start server due to missing or invalid server configuration.');
        return false;
    }

    setDataDir(serverConfig.dataDir || 'data');
    await loadCoreConfigurations();

    // The source cache is what config does not describe: this server reads NPCs, objects and maps from it. The
    // item group is built from the loaded items into the cache the update server serves; items are never read from
    // a cache here.
    const sourceCacheDir = serverConfig.cacheDir || 'cache';
    filestore = new Filestore(sourceCacheDir, { xteas: xteaRegions });

    await loadGameConfigurations();
    buildCache({
        sourceCacheDir,
        builtCacheDir: serverConfig.builtCacheDir || DEFAULT_BUILT_CACHE_DIR,
        items: itemMap,
        registry: itemRegistry,
    });
    saveItemRegistryIfDirty();
    return true;
}
