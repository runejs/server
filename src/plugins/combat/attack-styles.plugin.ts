import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findItem } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { SidebarTab } from '@engine/world/actor/player/player';
import { widgetScripts } from '@engine/world/config/widget';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { serverConfig } from '@server/game/game-server';
import { attackStyleTables, selectStyle, selectedStyle } from './core/attack-styles';

/**
 * Shows the combat tab for what the player wields, with their chosen style selected on it.
 */
export const showAttackStyleTab = (player: Player): void => {
    const { table, style } = selectedStyle(player);
    const wielded = player.getEquippedItem('main_hand');
    const name = wielded ? (findItem(wielded.itemId)?.name ?? 'Unknown') : 'Unarmed';

    player.modifyWidget(table.widget, { childId: 0, text: name });
    player.setSidebarWidget(SidebarTab.COMBAT, table.widget);
    player.settings.attackStyle = style.varp;
    player.outgoingPackets.updateClientConfig(widgetScripts.attackStyle, style.varp);
};

const sendAutoRetaliate = (player: Player): void => {
    player.outgoingPackets.updateClientConfig(widgetScripts.autoRetaliate, player.settings.autoRetaliateEnabled ? 0 : 1);
};

const onLogin: playerInitActionHandler = ({ player }) => {
    if (!serverConfig.tutorialEnabled || player.savedMetadata.tutorialComplete) {
        showAttackStyleTab(player);
    }
};

const onWeaponChange: equipmentChangeActionHandler = ({ player, equipmentSlot }) => {
    if (equipmentSlot === 'main_hand') {
        showAttackStyleTab(player);
    }
};

/**
 * A click on the combat tab: a style button, or the auto-retaliate toggle every weapon's tab carries.
 */
const onTabButton: buttonActionHandler = ({ player, widgetId, buttonId }) => {
    const { weaponStyle, table } = selectedStyle(player);
    if (table.widget !== widgetId) {
        // A click on a tab for a weapon the player no longer wields
        return;
    }

    if (buttonId === table.retaliateButton) {
        player.settings.autoRetaliateEnabled = !player.settings.autoRetaliateEnabled;
        sendAutoRetaliate(player);
        return;
    }

    const index = table.styles.findIndex(style => style.button === buttonId);
    if (index !== -1) {
        selectStyle(player, weaponStyle, index);
        player.outgoingPackets.updateClientConfig(widgetScripts.attackStyle, table.styles[index].varp);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:attack_styles',
    hooks: [
        { type: 'player_init', handler: onLogin },
        { type: 'equipment_change', handler: onWeaponChange },
        {
            type: 'button',
            widgetIds: Object.values(attackStyleTables).map(table => table.widget),
            handler: onTabButton,
        },
    ],
};

export default plugin;
