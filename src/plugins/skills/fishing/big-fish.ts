import { random } from '@engine/util/rng';

/** A fish too big to cook, for the taxidermist, now and then instead of the usual one. */
export interface BigFish {
    item: string;
    oneIn: number;
    message: string;
}

/**
 * What comes up when a fish is caught: the usual one, or, one time in so many, its big kind (since Construction, 31 May
 * 2006; 1 in 1,000 bass, 2,500 swordfish and 5,000 sharks, Mod Ash, 13 April 2015).
 * The experience is the usual one's (the OSRS wiki's page of each).
 */
export const landed = <Fish extends { item: string; message?: string; big?: BigFish }>(fish: Fish): { item: string; message?: string } =>
    fish.big && random() * fish.big.oneIn < 1 ? fish.big : fish;
