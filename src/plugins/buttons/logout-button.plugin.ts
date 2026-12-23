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
        // On film, "logout" as one word: video 3icqmjL5Nm8, 16 July 2006, at 1:34 (Lost City 377 and OSRS have two)
        player.sendMessage("You can't logout until 10 seconds after the end of combat.");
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
