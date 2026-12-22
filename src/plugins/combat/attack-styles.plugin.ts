import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findItem, onItemChanged } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { SidebarTab } from '@engine/world/actor/player/player';
import { widgetScripts } from '@engine/world/config/widget';
import { serverConfig } from '@server/game/game-server';
import { attackStyleTables, selectStyle, selectedStyle } from './core/attack-styles';
import { STAFF_SPELL_TEXT, autocastListFor, autocastSpellOf, clearAutocast, openedSpellList, showDefensiveCasting } from './core/autocast';
import { showSpecialBar, toggleSpecial } from './core/specials';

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
    showDefensiveCasting(player);

    // The special bar for a weapon with a special, and the energy it shows
    showSpecialBar(player);

    // A staff that can autocast shows the spell it is set to; anything else forgets one
    const spell = autocastSpellOf(player);
    if (spell && table.styles.some(candidate => candidate.stance === 'autocast')) {
        player.outgoingPackets.updateWidgetString(table.widget, STAFF_SPELL_TEXT, spell.name);
    } else {
        clearAutocast(player);
    }
};

// A weapon changed live (its style, animations or special): whoever wields it gets the combat tab it now has, with
// the special bar shown or hidden to match (and put away, as on wielding).
onItemChanged(item => {
    for (const player of activeWorld?.playerList ?? []) {
        if (player?.getEquippedItem('main_hand')?.itemId !== item.gameId) {
            continue;
        }
        if (!serverConfig.tutorialEnabled || player.savedMetadata.tutorialComplete) {
            showAttackStyleTab(player);
        }
    }
});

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
    if (table.special && buttonId === table.special.button) {
        toggleSpecial(player);
        return;
    }

    const index = table.styles.findIndex(style => style.button === buttonId);
    if (index === -1) {
        return;
    }
    if (table.styles[index].stance === 'autocast') {
        // A Spell style is chosen on the spell list, which takes the tab's place until a spell is picked
        openedSpellList(player, table.styles[index].defensive ?? false);
        player.setSidebarWidget(SidebarTab.COMBAT, autocastListFor(player).widget);
        return;
    }
    selectStyle(player, weaponStyle, index);
    player.outgoingPackets.updateClientConfig(widgetScripts.attackStyle, table.styles[index].varp);
    showDefensiveCasting(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:attack_styles',
    hooks: [
        { type: 'player_init', handler: onLogin },
        // Every equip and unequip, to follow the weapon: never the only hook, so an item's own equip hook still runs
        { type: 'equipment_change', handler: onWeaponChange, multi: true },
        {
            type: 'button',
            widgetIds: Object.values(attackStyleTables).map(table => table.widget),
            handler: onTabButton,
        },
    ],
};

export default plugin;
