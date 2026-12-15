import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { widgets } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { LOGOUT_BUTTON } from '@engine/world/actor/player/lock';
import { lastHitTick } from '@plugins/combat/core/combat-state';

/**
 * Ten seconds: how long after the last hit taken a player must wait before logging out.
 */
const LOGOUT_AFTER_COMBAT_TICKS = 16;

export const handler: buttonActionHandler = details => {
    const { player } = details;
    const held = player.lock.logoutRefusal();
    if (held) {
        player.sendMessage(held);
        return;
    }
    if (player.tickQueue.currentTick - lastHitTick(player) < LOGOUT_AFTER_COMBAT_TICKS) {
        player.sendMessage("You can't log out until 10 seconds after the end of combat.");
        return;
    }
    const playerName = player.username.toLowerCase();
    player.logout();

    // Update online players friends lists that have this player as a friend
    const otherPlayers = activeWorld.playerList.filter(p => p && p.friendsList.indexOf(playerName) !== -1);
    if (otherPlayers && otherPlayers.length !== 0) {
        otherPlayers.forEach(otherPlayer => otherPlayer.outgoingPackets.updateFriendStatus(playerName, 0));
    }
};

export default {
    pluginId: 'rs:logout_button',
    hooks: [
        {
            type: 'button',
            widgetId: widgets.logoutTab,
            buttonIds: LOGOUT_BUTTON,
            handler,
        },
    ],
};
