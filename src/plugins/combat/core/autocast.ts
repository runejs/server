import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { attackStyleTables, selectStyle, weaponStyleOf } from './attack-styles';
import { type CombatSpell, spellByKey } from './spells';

/**
 * The varbit the staff's combat tab reads to show a spell chosen for autocast.
 */
export const AUTOCAST_VARBIT = 2668;

/**
 * The staff tab's text that names the chosen spell, and the interface the spell is chosen on.
 */
export const STAFF_TAB_WIDGET = 90;
export const STAFF_SPELL_TEXT = 11;
export const AUTOCAST_CHOICE_WIDGET = 319;
export const AUTOCAST_CANCEL = 174;

/**
 * The spell a player has set a staff to cast on its own, or null.
 */
export const autocastSpellOf = (player: Player): CombatSpell | null => {
    const key = player.savedMetadata.autocastSpell;
    return typeof key === 'string' ? (spellByKey(key) ?? null) : null;
};

/**
 * Whether the player's tab is on the staff's Spell style, with a spell chosen: what makes a swing a cast.
 */
export const isAutocasting = (player: Player): boolean => {
    const table = attackStyleTables[weaponStyleOf(player)];
    const style = table.styles.find(candidate => candidate.varp === player.settings.attackStyle);
    return style?.stance === 'autocast' && autocastSpellOf(player) !== null;
};

/**
 * Sets the staff to cast the spell: the tab shows it and its Spell style is selected.
 */
export const setAutocast = (player: Player, spell: CombatSpell): void => {
    player.savedMetadata.autocastSpell = spell.key;
    const weaponStyle = weaponStyleOf(player);
    const index = attackStyleTables[weaponStyle].styles.findIndex(style => style.stance === 'autocast');
    if (index !== -1) {
        selectStyle(player, weaponStyle, index);
    }
    setVarbit(player, AUTOCAST_VARBIT, 1);
    player.outgoingPackets.updateWidgetString(STAFF_TAB_WIDGET, STAFF_SPELL_TEXT, spell.name);
};

/**
 * Forgets the autocast spell, as putting the staff down or running out of runes does.
 */
export const clearAutocast = (player: Player): void => {
    if (player.savedMetadata.autocastSpell === undefined) {
        return;
    }
    delete player.savedMetadata.autocastSpell;
    setVarbit(player, AUTOCAST_VARBIT, 0);
    player.outgoingPackets.updateWidgetString(STAFF_TAB_WIDGET, STAFF_SPELL_TEXT, 'Spell');
};
