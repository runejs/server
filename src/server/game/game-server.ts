import type { Server } from 'net';

import { logger } from '@runejs/common';
import { SocketServer, parseServerConfig } from '@runejs/common/net';
import { Filestore } from '@runejs/filestore';

import { loadCoreConfigurations, loadGameConfigurations, xteaRegions } from '@engine/config/config-handler';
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

    await loadCoreConfigurations();
    filestore = new Filestore(serverConfig.cacheDir || 'cache', { xteas: xteaRegions });

    await loadGameConfigurations();
    return true;
}
