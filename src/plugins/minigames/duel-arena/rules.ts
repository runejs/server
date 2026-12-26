import { type EquipmentSlot, type ItemDetails, equipmentIndex } from '@engine/config/item-config';
import type { FightMeans } from '@plugins/combat/core/strategy';

/**
 * The rules two duellists agree on, as varp 286 of the 435 holds them: a bit for each rule and, from bit 14, one for each
 * place something is worn that must stay empty. The client draws the ticks and the red signs from it (interface 107).
 */
export const RULES_VARP = 286;

export type DuelRule =
    | 'noForfeit'
    | 'noMovement'
    | 'noRanged'
    | 'noMelee'
    | 'noMagic'
    | 'noDrinks'
    | 'noFood'
    | 'noPrayer'
    | 'obstacles'
    | 'funWeapons'
    | 'noSpecials';

interface RuleDetails {
    bit: number;
    /** Its box and its words on interface 107: either is a click on it. */
    buttons: [number, number];
    /** What the second screen says of it under "During the duel:". */
    during: string;
}

/** The words are on film and on Jagex's own picture of the screen; the order below is the one they stand in there. */
export const RULES: Readonly<Record<DuelRule, RuleDetails>> = {
    noForfeit: { bit: 0, buttons: [144, 124], during: 'You can not forfeit the duel.' },
    noMovement: { bit: 1, buttons: [145, 132], during: 'You can not move.' },
    noRanged: { bit: 4, buttons: [148, 126], during: 'You can not use ranged attacks.' },
    noMelee: { bit: 5, buttons: [149, 127], during: 'You can not use melee attacks.' },
    noMagic: { bit: 6, buttons: [150, 125], during: 'You can not use magic attacks.' },
    noSpecials: { bit: 13, buttons: [158, 159], during: 'You can not use special attacks.' },
    noDrinks: { bit: 7, buttons: [151, 129], during: 'You can not use drinks.' },
    noFood: { bit: 8, buttons: [152, 130], during: 'You can not use food.' },
    noPrayer: { bit: 9, buttons: [153, 131], during: 'You can not use prayer.' },
    obstacles: { bit: 10, buttons: [155, 154], during: 'There will be obstacles in the arena.' },
    // UNVERIFIED (DA-6): this line alone is on no film. A film of a "Fun weapons" duel's second screen would settle it
    funWeapons: { bit: 12, buttons: [157, 156], during: "You can only use 'fun weapons'." },
};

const RULE_NAMES = Object.keys(RULES) as DuelRule[];

const FIRST_SLOT_BIT = 14;

/** The places something is worn and the button of each on interface 107. */
export const SLOT_BUTTONS: Readonly<Record<number, EquipmentSlot>> = {
    200: 'head',
    201: 'back',
    202: 'neck',
    203: 'quiver',
    204: 'main_hand',
    205: 'torso',
    206: 'off_hand',
    207: 'legs',
    208: 'ring',
    209: 'feet',
    210: 'hands',
};

const SLOTS = Object.values(SLOT_BUTTONS);

const slotBit = (slot: EquipmentSlot): number => FIRST_SLOT_BIT + equipmentIndex(slot);

export const hasRule = (rules: number, rule: DuelRule): boolean => (rules & (1 << RULES[rule].bit)) !== 0;

export const slotForbidden = (rules: number, slot: EquipmentSlot): boolean => (rules & (1 << slotBit(slot))) !== 0;

export const ruleOfButton = (button: number): DuelRule | undefined => RULE_NAMES.find(rule => RULES[rule].buttons.includes(button));

export const toggleSlot = (rules: number, slot: EquipmentSlot): number => rules ^ (1 << slotBit(slot));

/** Rules no fight could be fought under. */
const CONFLICTS: readonly { rules: readonly DuelRule[]; line: string }[] = [
    { rules: ['noRanged', 'noMelee', 'noMagic'], line: "You can't have No Ranged, No Melee and No Magic - how would you fight?" },
    { rules: ['noForfeit', 'noMelee'], line: "You can't have No Forfeit and No Melee - you could run out of ammo." },
    { rules: ['noMovement', 'noMelee'], line: "You can't have No Movement and No Melee - you could run out of ammo." },
    { rules: ['funWeapons', 'noMelee'], line: "You can't have No Melee and Fun Weapons." },
];

/**
 * The rules with one of them turned on or off, or why it may not be.
 * UNVERIFIED (DA-2): which rules shut each other out, and the words. They are RuneScape 3's (Lost City 377, duel_arena_settings.rs2), but
 * the last, which is ours after them. A film of 2005-07 with No Melee and No Forfeit both clicked would settle it.
 */
export const toggleRule = (rules: number, rule: DuelRule): { rules: number } | { refusal: string } => {
    const next = rules ^ (1 << RULES[rule].bit);
    const conflict =
        hasRule(next, rule) &&
        CONFLICTS.find(({ rules: together }) => together.includes(rule) && together.every(one => hasRule(next, one)));
    return conflict ? { refusal: conflict.line } : { rules: next };
};

/** Why a thing may not be worn in a duel by these rules: a two-handed weapon needs both hands' places (Jagex's manual, 1956). */
export const mayWear = (rules: number, item: ItemDetails): boolean => {
    const slot = item.equipmentData?.equipmentSlot;
    if (!slot) {
        return true;
    }
    if (item.equipmentData?.equipmentType === 'two_handed') {
        return !slotForbidden(rules, 'main_hand') && !slotForbidden(rules, 'off_hand');
    }
    return !slotForbidden(rules, slot);
};

export const forbidsSomeSlot = (rules: number): boolean => SLOTS.some(slot => slotForbidden(rules, slot));

const MEANS_RULES: Readonly<Record<FightMeans, { rule: DuelRule; line: string }>> = {
    melee: { rule: 'noMelee', line: 'Melee has been turned off for this duel.' },
    // UNVERIFIED (DA-3): the lines for ranged and magic are Lost City 377's, after a picture and after RuneScape 3; those for melee,
    // prayer and special attacks are on film. A film of 2005-07 of either refused would settle it
    ranged: { rule: 'noRanged', line: 'Ranging has been turned off for this duel.' },
    magic: { rule: 'noMagic', line: 'Magic has been turned off for this duel.' },
};

/** What is said of a way of attacking that a fight between two leaves out: a duel by its rules, a ring in a house by its kind. */
export const turnedOff = (means: FightMeans): string => MEANS_RULES[means].line;

/** Why the rules refuse a way of attacking, or undefined. */
export const meansRefusal = (rules: number, means: FightMeans): string | undefined => {
    const { rule, line } = MEANS_RULES[means];
    return hasRule(rules, rule) ? line : undefined;
};

/**
 * What the second screen says happens before the duel and holds during it. They are the same for
 * both players, whatever either wears.
 */
export const linesOf = (rules: number): { before: string[]; during: string[] } => {
    const before = [
        ...(forbidsSomeSlot(rules) ? ['Some worn items will be taken off.'] : []),
        ...(hasRule(rules, 'noDrinks') ? ['Boosted stats will be restored.'] : []),
        ...(hasRule(rules, 'noPrayer') ? ['Existing prayers will be stopped.'] : []),
    ];
    const during = RULE_NAMES.filter(rule => hasRule(rules, rule)).map(rule => RULES[rule].during);
    return {
        before: before.length ? before : ['Nothing will be changed.'],
        during: during.length ? during : ['You will fight using normal combat.'],
    };
};
