import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { activeWorld } from '@engine/world';
import { schedule } from '@engine/world/task';
import { serverConfig } from '@server/game/game-server';
import { clientOutdated, missingClientFeatures, requiredClientFeatures, updateLines } from './client-version';

/** How long after logging in a release client has to report its version: it sends it with its first packets. */
const REPORT_TICKS = 5;
/** How long the update message stays up before the player is logged out. */
const READ_TICKS = 8;

/**
 * Turns away clients older than the server's minimumClientVersion, or without a feature the server needs (group 64's
 * newer sequence format, when the server serves it): the player is told what they have, what the server needs and where
 * to get it, then logged out. No minimum and nothing needed, no check.
 */
const handler: playerInitActionHandler = async ({ player }) => {
    const minimum = serverConfig.minimumClientVersion;
    const required = requiredClientFeatures(serverConfig);
    if (minimum === undefined && !required) {
        return;
    }
    await schedule(REPORT_TICKS);
    const reported = player.metadata.clientRelease;
    const missing = missingClientFeatures(required, player.metadata.clientFeatures);
    if (!activeWorld.playerOnline(player) || (!clientOutdated(minimum, reported) && !missing)) {
        return;
    }
    for (const line of updateLines(minimum, reported, serverConfig.clientDownload, missing)) {
        player.sendMessage(line);
    }
    await schedule(READ_TICKS);
    if (activeWorld.playerOnline(player)) {
        player.logout();
    }
};

export default {
    pluginId: 'rs:client_version',
    hooks: [{ type: 'player_init', handler }],
};
