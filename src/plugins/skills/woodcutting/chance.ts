import { statRandom, statRandomOdds } from '@engine/world/skill-util/stat-random';
import type { Axe, Tree } from './woodcutting.constants';

/**
 * The odds, out of 256, that one roll yields a log: Jagex's pair for this axe on this tree, through the game's own
 * `stat_random`. They can pass 256, which is simply a certain log.
 */
export const chopChance = (tree: Tree, axe: Axe, level: number): number => {
    const { low, high } = tree.chance[axe.metal];
    return statRandomOdds(level, low, high);
};

/** One roll against `chopChance`. */
export const rollChop = (tree: Tree, axe: Axe, level: number): boolean => {
    const { low, high } = tree.chance[axe.metal];
    return statRandom(level, low, high);
};
