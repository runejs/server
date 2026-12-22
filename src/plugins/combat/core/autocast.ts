import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import * as table from '../../../../data/config/combat-spells.json';
import { attackStyleTables, selectStyle, selectedStyle, weaponStyleOf } from './attack-styles';
import { type Spellbook, spellbookOf } from './spellbook';
import { type CombatSpell, spellByKey } from './spells';
import { wieldedWeapon } from './weapons';

/**
 * The varbit that says a staff casts defensively, Jagex's `autocast_defmode`. The staff tab's upper Spell button is lit
 * when it is 1, the lower when it and the attack style (varp 43) together make 3.
 */
export const DEFENSIVE_CASTING_VARBIT = 2668;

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

/** Which of the staff tab's two Spell buttons opened the spell list the player has up. */
const listOpenedDefensively = new WeakSet<Player>();

/** Remembers the Spell style whose button opened the list, for the spell chosen there. */
export const openedSpellList = (player: Player, defensive: boolean): void => {
    if (defensive) {
        listOpenedDefensively.add(player);
    } else {
        listOpenedDefensively.delete(player);
    }
};

/** Tells the staff tab whether the selected style casts defensively: whenever a style is chosen or the tab is shown. */
export const showDefensiveCasting = (player: Player): void => {
    setVarbit(player, DEFENSIVE_CASTING_VARBIT, selectedStyle(player).style.defensive ? 1 : 0);
};

/**
 * Sets the staff to cast the spell: the tab shows it, and the Spell style that opened the list is selected.
 */
export const setAutocast = (player: Player, spell: CombatSpell): void => {
    player.savedMetadata.autocastSpell = spell.key;
    const weaponStyle = weaponStyleOf(player);
    const defensive = listOpenedDefensively.has(player);
    const index = attackStyleTables[weaponStyle].styles.findIndex(
        style => style.stance === 'autocast' && (style.defensive ?? false) === defensive,
    );
    if (index !== -1) {
        selectStyle(player, weaponStyle, index);
    }
    showDefensiveCasting(player);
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
    player.outgoingPackets.updateWidgetString(STAFF_TAB_WIDGET, STAFF_SPELL_TEXT, 'Spell');
};
