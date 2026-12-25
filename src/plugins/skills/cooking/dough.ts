import type { Player } from '@engine/world/actor/player/player';
import { dough } from '../../../../data/config/cooking-recipes.json';
import { give, take } from './by-hand';

/** What dough can be mixed with, and what each leaves (2004scape's dough.rs2: a waterskin a drink less). */
export const WATER = dough.water as Record<string, string>;

/**
 * Mixes a pot of flour with water into `makes`, leaving the pot and what held the water. Which dough, what is said and
 * whether there is room are the caller's. Answers whether both were there to mix.
 */
export const mixDough = (player: Player, flour: string, water: string, makes: string): boolean => {
    if (!take(player, [flour, water])) {
        return false;
    }
    give(player, [dough.emptied, WATER[water], makes]);
    return true;
};
