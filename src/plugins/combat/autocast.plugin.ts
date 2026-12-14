import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { showAttackStyleTab } from './attack-styles.plugin';
import { autocastListByWidget, autocastLists, setAutocast } from './core/autocast';
import { canCast, spellByKey } from './core/spells';

/**
 * A staff's spell list, opened by its Spell style: each button sets the spell the cache labels it with, and Cancel
 * brings the tab back. Choosing one the player can cast sets the staff to it and brings the tab back; choosing one
 * they cannot says why and leaves the list up.
 */
const choose: buttonActionHandler = ({ player, widgetId, buttonId }) => {
    const list = autocastListByWidget(widgetId);
    if (!list) {
        return;
    }
    if (buttonId === list.cancel) {
        showAttackStyleTab(player);
        return;
    }
    const key = list.buttons[String(buttonId)];
    const spell = key ? spellByKey(key) : undefined;
    if (!spell || !canCast(player, spell)) {
        return;
    }
    setAutocast(player, spell);
    showAttackStyleTab(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:autocast',
    hooks: [{ type: 'button', widgetIds: autocastLists.map(list => list.widget), handler: choose }],
};

export default plugin;
