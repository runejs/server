import { randomBetween } from '@engine/util/rng';
import type { Axe, Tree } from './woodcutting.constants';

const ROLL_SIZE = 256;
const BRONZE_SPEED = 4;

/**
 * The odds, out of 256, that one swing yields a log: the tree's bronze odds interpolated between level 1 and
 * level 99, then scaled by the axe. An axe can push the odds past 256, which is simply a certain swing.
 */
export const chopChance = (tree: Tree, axe: Axe, level: number): number => {
    const { low, high } = tree.chance;
    const atLevel = Math.floor((low * (99 - level) + high * (level - 1)) / 98);
    return Math.floor((atLevel * axe.speed) / BRONZE_SPEED);
};

/**
 * One swing's roll against `chopChance`.
 */
export const rollChop = (tree: Tree, axe: Axe, level: number): boolean => randomBetween(0, ROLL_SIZE - 1) < chopChance(tree, axe, level);
