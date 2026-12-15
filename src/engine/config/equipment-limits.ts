import type { EquipmentData, ItemDetails } from '@engine/config/item-config';

/**
 * What the game's own items allow, per equipment slot, for judging stats content writes for a quest item: the lowest
 * and highest each bonus takes among the static items in that slot, and the best total any of them has. A quest item
 * may not go outside the slot's range (an error); above the best total is for the keeper to judge (a warning).
 */
export interface SlotLimits {
    /** `offensive.stab`, `defensive.magic`, `skill.strength`, `offensive.speed`: [lowest, highest] in the slot. */
    ranges: Record<string, [number, number]>;
    /** The highest total of every bonus but speed any static item in the slot has. */
    best: number;
    bestKey: string;
}

export interface EquipmentLimits {
    slots: Record<string, SlotLimits>;
    /** Each weapon style, with the attack animation names its style table plays. */
    styles: Record<string, string[]>;
    /** Animation (sequence) ids exist below this. */
    sequenceCount: number;
}

/** Every bonus an item has, by `group.name`. */
export const bonusesOf = (equipment: Partial<EquipmentData> | undefined): Record<string, number> => {
    const out: Record<string, number> = {};
    const add = (group: string, bonuses: object | undefined) => {
        for (const [name, value] of Object.entries(bonuses ?? {})) {
            if (typeof value === 'number') {
                out[`${group}.${name}`] = value;
            }
        }
    };
    add('offensive', equipment?.offensiveBonuses);
    add('defensive', equipment?.defensiveBonuses);
    add('skill', equipment?.skillBonuses);
    return out;
};

/** The sum of every bonus but attack speed. */
export const bonusTotal = (equipment: Partial<EquipmentData> | undefined): number =>
    Object.entries(bonusesOf(equipment))
        .filter(([name]) => name !== 'offensive.speed')
        .reduce((sum, [, value]) => sum + value, 0);

export const computeEquipmentLimits = (
    staticItems: ItemDetails[],
    styleTables: Record<string, { styles: { animation: string }[] }>,
    sequenceCount: number,
): EquipmentLimits => {
    const slots: Record<string, SlotLimits> = {};
    for (const item of staticItems) {
        const slot = item.equipmentData?.equipmentSlot;
        if (!slot) {
            continue;
        }
        const limits = (slots[slot] ??= { ranges: {}, best: Number.NEGATIVE_INFINITY, bestKey: '' });
        for (const [name, value] of Object.entries(bonusesOf(item.equipmentData))) {
            const range = limits.ranges[name];
            limits.ranges[name] = range ? [Math.min(range[0], value), Math.max(range[1], value)] : [value, value];
        }
        const total = bonusTotal(item.equipmentData);
        if (total > limits.best) {
            limits.best = total;
            limits.bestKey = item.key;
        }
    }
    const styles = Object.fromEntries(
        Object.entries(styleTables).map(([style, table]) => [style, [...new Set(table.styles.map(entry => entry.animation))]]),
    );
    return { slots, styles, sequenceCount };
};
