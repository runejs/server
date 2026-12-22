import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { widgets } from '@engine/config/config-handler';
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
    // The click is played in the coming tick, which the player's clock has not counted yet
    const now = player.tickQueue.currentTick + 1;
    if (now - lastHitTick(player) < LOGOUT_AFTER_COMBAT_TICKS) {
        player.sendMessage("You can't log out until 10 seconds after the end of combat.");
        return;
    }
    player.logout();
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
