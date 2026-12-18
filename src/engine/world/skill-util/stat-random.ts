import { randomBetween } from '@engine/util/rng';

/** A stat roll's odds are out of this many. */
export const STAT_RANDOM_ROLL = 256;

/**
 * The odds, out of 256, that the game's `stat_random` succeeds at a level: `low` at level 1 rising to `high` at level
 * 99, plus one. Odds past 256 always succeed.
 */
export const statRandomOdds = (level: number, low: number, high: number): number =>
    Math.floor((low * (99 - level)) / 98) + Math.floor((high * (level - 1)) / 98) + 1;

/** The game's `stat_random`, through the seeded source so a scene replays. */
export const statRandom = (level: number, low: number, high: number): boolean =>
    statRandomOdds(level, low, high) > randomBetween(0, STAT_RANDOM_ROLL - 1);
