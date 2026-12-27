import { STAT_RANDOM_ROLL, statRandomOdds } from '@engine/world/skill-util/stat-random';

/**
 * What a plunderer tries, and what it is worth.
 *
 * The odds are in the game's own form, so many out of 256 from level 1 to 99, by the OSRS wiki. The recordings 1857, 552, 549 and 1843 bear out the urn, the
 * doors and the trap: 341 of 426 doors without a lockpick where 342 are to be expected, 248 of 260 with one where it is 250, 348 of 373 traps where it is 353.
 *
 * UNVERIFIED (PP-11): that they are those of 2006. Neither wiki has a change of them, and nobody wrote counts down then. A film with enough tries, or a
 * page with counts of its day, would settle it.
 */
const ODDS = {
    urn: [100, 180],
    /** After the snake in it has been looked for, and is left as it is. */
    urnWithSnakeSeen: [130, 220],
    snake: [160, 250],
    door: [130, 220],
    doorWithLockpick: [160, 250],
    trap: [160, 250],
    chest: [130, 220],
    /** The mummy's, in the pyramid's wall: 49 recorded, and one that did not open. */
    outerDoor: [160, 250],
} as const satisfies Record<string, readonly [low: number, high: number]>;
export type Deed = keyof typeof ODDS;

/** Each chamber makes these one less. Not the trap, and of the chest nobody says. */
const HARDER_FURTHER_IN: ReadonlySet<Deed> = new Set(['urn', 'urnWithSnakeSeen', 'snake', 'door', 'doorWithLockpick']);

/** How likely it is to come off, from 0 to 1, in the first chamber (0) or further in. */
export const chanceOf = (deed: Deed, chamber: number, level: number): number => {
    const [low, high] = ODDS[deed];
    const less = HARDER_FURTHER_IN.has(deed) ? chamber : 0;
    return Math.min(1, statRandomOdds(level, low - less, high - less) / STAT_RANDOM_ROLL);
};

/**
 * Thieving experience by chamber, and Strength for the lid of a sarcophagus: the RuneScape wiki of 23 October 2006, put right there on 4 January 2007, and in
 * the recordings the same. Charming a snake teaches nothing.
 */
export const EXPERIENCE = {
    urn: [60, 90, 150, 215, 300, 450, 675, 825],
    urnWithSnakeSeen: [40, 60, 100, 140, 200, 300, 450, 550],
    snake: [20, 30, 50, 70, 100, 150, 225, 275],
    chest: [40, 60, 100, 140, 200, 300, 450, 550],
    door: [40, 60, 100, 140, 200, 300, 450],
    doorWithLockpick: [20, 30, 50, 70, 100, 150, 225],
    sarcophagus: [20, 30, 50, 70, 100, 150, 225, 275],
} as const;
export const TRAP_EXPERIENCE = 10;
/** The mummy's door only; the three empty tombs teach nothing. */
export const OUTER_DOOR_EXPERIENCE = 20;
