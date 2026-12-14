import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { schedule } from '@engine/world/task';
import { registerAdminOp } from '@server/admin/admin-server';
import { LoginLog } from './login-log';

/** How long to wait for a release client's version report before the login is logged. */
const VERSION_TICKS = 3;

const logins = new LoginLog();

const handler: playerInitActionHandler = async ({ player }) => {
    await schedule(VERSION_TICKS);
    logins.add({
        username: player.username,
        at: Date.now(),
        newAccount: player.newAccount,
        ...(player.metadata.clientRelease !== undefined ? { clientVersion: player.metadata.clientRelease } : {}),
    });
};

/**
 * Who logged in, for whoever watches the server (the login alert on the operator's Mac): `player_logins` with
 * `after`, the last id seen, returns the logins since.
 */
registerAdminOp('player_logins', request => logins.after(typeof request.after === 'number' ? request.after : 0));

export default {
    pluginId: 'rs:login_log',
    hooks: [{ type: 'player_init', handler }],
};
