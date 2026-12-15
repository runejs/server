import { type EquipmentLimits, bonusTotal, bonusesOf } from '@engine/config/equipment-limits';
import type { ItemDetails } from '@engine/config/item-config';

/**
 * What is wrong with the worn side of an item a running server changes or adds (`item_edit`, `item_add`), judged on
 * the item as the loader made it, so a full config, a clone with overrides and an edit are judged alike. Only what
 * the change brought is reported: an item's own quirks it already had (a static weapon whose style table names an
 * animation it lacks) never block an unrelated edit, and a clone starts with its source's.
 *
 * Errors refuse the change. A warning (bonuses above the best item in the slot) is for the keeper or the operator to
 * judge, as for quest items (phase 7).
 */
export interface LiveItemProblems {
    errors: string[];
    warnings: string[];
}

const SKILLS = [
    'attack',
    'defence',
    'strength',
    'hitpoints',
    'ranged',
    'prayer',
    'magic',
    'cooking',
    'woodcutting',
    'fletching',
    'fishing',
    'firemaking',
    'crafting',
    'smithing',
    'mining',
    'herblore',
    'agility',
    'thieving',
    'slayer',
    'farming',
    'runecrafting',
    'construction',
];

/** A special attack's energy is a percentage of the bar. */
const MAX_SPECIAL_ENERGY = 100;
const MAX_ATTACK_RANGE = 10;

const problemsOf = (item: ItemDetails, limits: EquipmentLimits | null, isSpecial: (key: string) => boolean): LiveItemProblems => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const equipment = item.equipmentData;
    if (!equipment) {
        return { errors, warnings };
    }
    for (const [skill, level] of Object.entries(equipment.requirements?.skills ?? {})) {
        if (!SKILLS.includes(skill)) {
            errors.push(`a requirement names "${skill}", which is not a skill`);
        } else if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > 99) {
            errors.push(`a ${skill} requirement is a level from 1 to 99, not ${level}`);
        }
    }
    const slot = equipment.equipmentSlot;
    const slotLimits = limits?.slots[slot];
    if (slotLimits) {
        for (const [name, value] of Object.entries(bonusesOf(equipment))) {
            const [low, high] = slotLimits.ranges[name] ?? [0, 0];
            if (!Number.isInteger(value)) {
                errors.push(`${name} is a whole number, not ${value}`);
            } else if (value < low || value > high) {
                errors.push(`${name} ${value} is outside what the game's ${slot} items have (${low} to ${high})`);
            }
        }
    }
    const weapon = equipment.weaponInfo;
    if (weapon && limits) {
        const needed = limits.styles[weapon.style];
        if (!needed) {
            errors.push(`"${weapon.style}" is not a weapon style (combat-styles.json)`);
        }
        const attack = weapon.animations?.attack ?? {};
        const missing = (needed ?? []).filter(name => attack[name] === undefined);
        if (weapon.animations && missing.length) {
            errors.push(`the ${weapon.style} style also needs attack animations for: ${missing.join(', ')}`);
        }
        if (weapon.animations && weapon.animations.block === undefined) {
            errors.push('a weapon with attack animations needs a block animation');
        }
        const animations = weapon.animations;
        const ids = [...Object.values(attack), animations?.block, animations?.stand, animations?.walk, animations?.run];
        for (const id of ids.filter((id): id is number => id !== undefined)) {
            if (!Number.isInteger(id) || id < 0 || id >= limits.sequenceCount) {
                errors.push(`animation ${id} is not one the game has`);
            }
        }
        if (
            weapon.attack_range !== undefined &&
            (!Number.isInteger(weapon.attack_range) || weapon.attack_range < 1 || weapon.attack_range > MAX_ATTACK_RANGE)
        ) {
            errors.push(`attack_range is 1 to ${MAX_ATTACK_RANGE} tiles, not ${weapon.attack_range}`);
        }
    }
    const special = weapon?.special_attack;
    if (special) {
        if (!isSpecial(special.key)) {
            errors.push(`special_attack.key "${special.key}" is no special attack the server has`);
        }
        if (!Number.isInteger(special.energy) || special.energy < 1 || special.energy > MAX_SPECIAL_ENERGY) {
            errors.push(`special_attack.energy is a percentage of the bar, 1 to ${MAX_SPECIAL_ENERGY}, not ${special.energy}`);
        }
    }
    if (slotLimits && !errors.length) {
        const total = bonusTotal(equipment);
        if (total > slotLimits.best) {
            warnings.push(
                `its bonuses total ${total}, above the best ${slot} item in the game (${slotLimits.bestKey}, ${slotLimits.best}): is that what you want?`,
            );
        }
    }
    return { errors, warnings };
};

/**
 * The problems `after` has that `before` did not: `before` is the item as it was (an edit), or the item it was cloned
 * from (an addition), or null (an addition from a full config, judged whole).
 */
export const liveItemProblems = (
    before: ItemDetails | null,
    after: ItemDetails,
    limits: EquipmentLimits | null,
    isSpecial: (key: string) => boolean,
): LiveItemProblems => {
    const had = before ? problemsOf(before, limits, isSpecial) : { errors: [], warnings: [] };
    const has = problemsOf(after, limits, isSpecial);
    return {
        errors: has.errors.filter(problem => !had.errors.includes(problem)),
        warnings: has.warnings.filter(problem => !had.warnings.includes(problem)),
    };
};
