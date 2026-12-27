import { randomBetween } from '@engine/util/rng';

/** One of several, by chance. */
export const oneOf = <T>(all: readonly T[]): T => all[randomBetween(0, all.length - 1)];
