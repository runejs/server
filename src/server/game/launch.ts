import { loadPackets } from '@engine/net/inbound-packet-handler';
import { watchForChanges, watchSource } from '@engine/util/watch';
import { activateGameWorld } from '@engine/world';
import { startAdminServer } from '@server/admin/admin-server';
import { watchForStall } from '@server/game/stall-watch';
import { openGatewayServer, serverConfig, setupConfig } from '@server/game/game-server';

/**
 * Configures the game server, parses the asset file store, initializes the game world,
 * and finally spins up the game server itself.
 */
export async function launchGameServer(): Promise<void> {
    const config = await setupConfig();
    if (!config) {
        return;
    }
    await loadPackets();
    const world = await activateGameWorld();

    if (process.argv.indexOf('-fakePlayers') !== -1) {
        world.generateFakePlayers();
    }

    openGatewayServer(serverConfig.host, serverConfig.port);

    if (serverConfig.adminPort) {
        await startAdminServer(serverConfig.adminPort, serverConfig.adminHost);
    }

    // Only where something starts the server again: a debugger's breakpoint is a stopped world too
    if (process.env.RUNEJS_RESTART_WHEN_STOPPED === '1') {
        watchForStall(
            () => world.currentTick,
            () => world.saveOnlinePlayers(),
        );
    }

    watchSource('src/').subscribe(() => world.saveOnlinePlayers());
    watchForChanges('dist/plugins/', /[/\\]plugins[/\\]/);
}
