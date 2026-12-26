import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/** How a rule has a spell cast: with other experience than the spell's own, or without its runes. */
export interface CastAs {
    experience?: number;
    runeless?: boolean;
}

/** A spell of the spellbook clicked on something in the pack, before anything is asked of the player. */
export interface ItemSpell {
    /** The spell's key: `rs:enchant_level1`, `rs:high_alch`. */
    spell: string;
    item: Item;
    slot: number;
    /** Whether the player has the level and the runes, being told what they lack. */
    canCast: (as?: CastAs) => boolean;
    /** Casts it: the runes, the experience, the look and the wait. What becomes of the item is for whoever calls it. */
    cast: (as?: CastAs) => void;
}

/** Takes a spell on an item over: true when it has dealt with it, and the spell does not do what it does elsewhere. */
export type ItemSpellRule = (player: Player, itemSpell: ItemSpell) => boolean;

const rules = new Map<string, ItemSpellRule>();

export const setItemSpellRule = (name: string, rule: ItemSpellRule): void => {
    rules.set(name, rule);
};

export const itemSpellTakenOver = (player: Player, itemSpell: ItemSpell): boolean =>
    [...rules.values()].some(rule => rule(player, itemSpell));
