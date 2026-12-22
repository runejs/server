import type { Appearance } from '@engine/world/actor/player/player-data';

/**
 * What a player's look becomes when they change gender: the identity kits of the other gender nearest to their own, by
 * Lost City 377's engine (Player.MALE_FEMALE_MAP and FEMALE_MALE_MAP). There is not always a match, so changing back
 * need not give the old look. A man made of a woman is clean-shaven.
 */
const CLEAN_SHAVEN = 14;

const WOMANS: Record<number, number> = {
    // Hair
    0: 45,
    1: 47,
    2: 48,
    3: 49,
    4: 50,
    5: 51,
    6: 52,
    7: 53,
    8: 54,
    9: 55,
    // Tops
    18: 56,
    19: 56,
    20: 56,
    21: 56,
    22: 56,
    23: 56,
    24: 56,
    25: 56,
    // Arms
    26: 61,
    27: 63,
    28: 62,
    29: 65,
    30: 64,
    31: 63,
    32: 66,
    // Hands
    33: 67,
    34: 68,
    35: 69,
    // Legs
    36: 70,
    37: 71,
    38: 72,
    39: 76,
    40: 75,
    41: 78,
    // Feet
    42: 79,
    43: 80,
    44: 81,
};

const MANS: Record<number, number> = {
    45: 0,
    46: 0,
    47: 1,
    48: 2,
    49: 3,
    50: 4,
    51: 5,
    52: 6,
    53: 7,
    54: 8,
    55: 9,
    56: 18,
    57: 18,
    58: 18,
    59: 18,
    60: 18,
    61: 26,
    62: 27,
    63: 28,
    64: 29,
    65: 29,
    66: 32,
    67: 33,
    68: 34,
    69: 35,
    70: 36,
    71: 37,
    72: 38,
    73: 36,
    74: 36,
    75: 40,
    76: 39,
    77: 36,
    78: 41,
    79: 42,
    80: 43,
    81: 44,
};

export const ofTheOtherGender = (look: Appearance): Appearance => {
    const woman = look.gender === 0;
    const kits = woman ? WOMANS : MANS;
    const other = (kit: number, plainest: number): number => kits[kit] ?? plainest;
    return {
        ...look,
        gender: woman ? 1 : 0,
        head: other(look.head, woman ? 45 : 0),
        // A woman's is never drawn
        facialHair: CLEAN_SHAVEN,
        torso: other(look.torso, woman ? 56 : 18),
        arms: other(look.arms, woman ? 61 : 26),
        hands: other(look.hands, woman ? 67 : 33),
        legs: other(look.legs, woman ? 70 : 36),
        feet: other(look.feet, woman ? 79 : 42),
    };
};
