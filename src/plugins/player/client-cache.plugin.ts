import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { activeWorld } from '@engine/world';
import { schedule } from '@engine/world/task';
import { builtCacheCrcs } from '@server/game/game-server';
import { cacheStale, staleCacheLines } from './client-cache';

/** How long the notice stays up before the player is logged out, as the version check does. */
const READ_TICKS = 8;

/**
 * Turns away a client that holds an older copy of the items than the update server serves (a deploy changed the
 * items while it was running): the player is told to restart the client, then logged out.
 */
const handler: playerInitActionHandler = async ({ player }) => {
    if (!cacheStale(builtCacheCrcs, player.metadata.clientCacheCrcs)) {
        return;
    }
    for (const line of staleCacheLines()) {
        player.sendMessage(line);
    }
    await schedule(READ_TICKS);
    if (activeWorld.playerOnline(player)) {
        player.logout();
    }
};

export default {
    pluginId: 'rs:client_cache',
    hooks: [{ type: 'player_init', handler }],
};
