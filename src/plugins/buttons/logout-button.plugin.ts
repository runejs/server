import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { widgets } from '@engine/config/config-handler';
import { LOGOUT_BUTTON } from '@engine/world/actor/player/lock';
import { contentTakesLogout, tryLogout } from './logout-asked';

export const handler: buttonActionHandler = async ({ player }) => {
    // An encounter's refusal goes before the content's say
    if (!player.lock.logoutRefusal() && contentTakesLogout(player)) {
        return;
    }
    await tryLogout(player);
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
