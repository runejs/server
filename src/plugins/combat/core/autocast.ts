import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { attackStyleTables, selectStyle, weaponStyleOf } from './attack-styles';
import * as table from '../../../../data/config/combat-spells.json';
import { type Spellbook, spellbookOf } from './spellbook';
import { type CombatSpell, spellByKey } from './spells';
import { wieldedWeapon } from './weapons';

/**
 * The varbit the staff's combat tab reads to show a spell chosen for autocast.
 */
export const AUTOCAST_VARBIT = 2668;

/**
 * The staff tab's text that names the chosen spell.
 */
export const STAFF_TAB_WIDGET = 90;
export const STAFF_SPELL_TEXT = 11;

/**
 * A staff's spell list, as `data/config/combat-spells.json` writes it: the interface, its Cancel, and which spell
 * each button sets; the weapons that open it, and the book they must be cast from, when it is not the standard list.
 */
export interface AutocastList {
    key: string;
    widget: number;
    cancel: number;
    buttons: Record<string, string>;
    weapons?: string[];
    book?: Spellbook;
}

export const autocastLists: readonly AutocastList[] = (table as unknown as { autocastLists: AutocastList[] }).autocastLists;

const STANDARD_LIST = autocastLists.find(list => list.weapons === undefined)!;

/**
 * The list the player's staff opens: the first whose weapons include it and whose book is the player's, as the
 * ancient staff opens the Ancients only on that book, or the standard list.
 */
export const autocastListFor = (player: Player): AutocastList => {
    const wielded = wieldedWeapon(player)?.key;
    const book = spellbookOf(player);
    return (
        autocastLists.find(list => wielded !== undefined && list.weapons?.includes(wielded) && (list.book ?? 'standard') === book) ??
        STANDARD_LIST
    );
};

export const autocastListByWidget = (widget: number): AutocastList | undefined => autocastLists.find(list => list.widget === widget);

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
