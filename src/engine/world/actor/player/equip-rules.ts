import type { ItemDetails } from '@engine/config/item-config';
import type { Player } from './player';

/**
 * Content's own rules on what a player may wear, over the item's level and quest requirements: the lines that refuse
 * it, or undefined to let it be (the Mage Arena's god capes and staves, which will not be worn with another god's).
 */
export type EquipRule = (player: Player, item: ItemDetails) => string[] | undefined;

const rules = new Map<string, EquipRule>();

/**
 * Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again).
 */
export const setEquipRule = (name: string, rule: EquipRule): void => {
    rules.set(name, rule);
};

/**
 * The lines every rule refusing the item gives, none when all let it be.
 */
export const equipRefusals = (player: Player, item: ItemDetails): string[] => {
    const refusals: string[] = [];
    for (const rule of rules.values()) {
        refusals.push(...(rule(player, item) ?? []));
    }
    return refusals;
};

/**
 * Content's own rules on what a player may take off by hand: the lines that refuse it, or undefined to let it be (kegs balanced on the
 * head, which stay there until they fall).
 */
export type UnequipRule = (player: Player, itemId: number) => string[] | undefined;

const unequipRules = new Map<string, UnequipRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setUnequipRule = (name: string, rule: UnequipRule): void => {
    unequipRules.set(name, rule);
};

/** The lines every rule that keeps the item on gives; undefined when all let it come off. */
export const unequipRefusals = (player: Player, itemId: number): string[] | undefined => {
    const refusals = [...unequipRules.values()].map(rule => rule(player, itemId)).filter(lines => lines !== undefined);
    return refusals.length > 0 ? refusals.flat() : undefined;
};
