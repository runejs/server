import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { widgets } from '@engine/config/config-handler';
import { LOGOUT_BUTTON } from '@engine/world/actor/player/lock';
import { stillInTheFight } from '@plugins/combat/core/combat-state';

export const handler: buttonActionHandler = details => {
    const { player } = details;
    const held = player.lock.logoutRefusal();
    if (held) {
        player.sendMessage(held);
        return;
    }
    if (stillInTheFight(player)) {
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
