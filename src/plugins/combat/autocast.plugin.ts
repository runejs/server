import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { showAttackStyleTab } from './attack-styles.plugin';
import { AUTOCAST_CANCEL, AUTOCAST_CHOICE_WIDGET, setAutocast } from './core/autocast';
import { autocastSpells, canCast } from './core/spells';

/**
 * The spell list a staff's Spell style opens: its buttons are the combat spells in spellbook order, and
 * Cancel. Choosing one the player can cast sets the staff to it and brings the tab back; choosing one they
 * cannot says why and leaves the list up.
 */
const choose: buttonActionHandler = ({ player, buttonId }) => {
    if (buttonId === AUTOCAST_CANCEL) {
        showAttackStyleTab(player);
        return;
    }
    const spell = autocastSpells[buttonId];
    if (!spell || !canCast(player, spell)) {
        return;
    }
    setAutocast(player, spell);
    showAttackStyleTab(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:autocast',
    hooks: [{ type: 'button', widgetIds: [AUTOCAST_CHOICE_WIDGET], handler: choose }],
};

export default plugin;
