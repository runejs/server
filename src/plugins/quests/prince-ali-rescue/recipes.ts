import {
    ASHES,
    BALL_OF_WOOL,
    BLONDE_WIG,
    BRONZE_BAR,
    BRONZE_KEY,
    BUCKET_OF_WATER,
    JUG_OF_WATER,
    KEY_PRINT,
    KeyStatus,
    type KeyStatusValue,
    PASTE,
    PINK_SKIRT,
    POT_OF_FLOUR,
    REDBERRIES,
} from './stages';

/**
 * What the rescue's helpers ask for, as 2004scape's scripts check it: an inventory is anything that counts items by
 * key, so these read the same in the game and in a test.
 */
export interface Holdings {
    amount(itemKey: string): number;
}

const holds = (held: Holdings, itemKey: string, count = 1): boolean => held.amount(itemKey) >= count;

/** Ned's prices and wool (ned.rs2). */
export const ROPE_PRICE = 15;
export const ROPE_WOOL = 4;
export const WIG_WOOL = 3;
/** What Leela, or Osman, asks for a key lost after it was handed over. */
export const NEW_KEY_PRICE = 15;
/** Leela's "at least 3 beers"; Joe takes one, then two more at once (joe_guard.rs2). */
export const JOE_FIRST_BEERS = 1;
export const JOE_MORE_BEERS = 2;

/** The water Aggie takes for the paste: a bucket before a jug, the container and all (aggie.rs2). */
export const pasteWater = (held: Holdings): string | null =>
    holds(held, BUCKET_OF_WATER) ? BUCKET_OF_WATER : holds(held, JUG_OF_WATER) ? JUG_OF_WATER : null;

/** What goes into Aggie's skin paste besides the water. */
export const PASTE_DRY = [REDBERRIES, POT_OF_FLOUR, ASHES] as const;

/** Aggie's skin paste: ash, flour and water for the base, redberries for the colour. */
export const pasteIngredients = (held: Holdings): string[] | null => {
    const water = pasteWater(held);
    return water && PASTE_DRY.every(key => holds(held, key)) ? [...PASTE_DRY, water] : null;
};

/** The disguise: a blonde wig, a skirt like Keli's and something to lighten the prince's skin. */
export const DISGUISE = [BLONDE_WIG, PINK_SKIRT, PASTE] as const;

export const hasDisguise = (held: Holdings): boolean => DISGUISE.every(item => holds(held, item));

/** What Leela must see before the guard is dealt with, and what the prince takes: the key and the disguise. */
export const hasEscapeKit = (held: Holdings): boolean => holds(held, BRONZE_KEY) && hasDisguise(held);

/** Osman makes the key from a print and a bronze bar, once. */
export const osmanCanMakeKey = (status: KeyStatusValue, held: Holdings): boolean =>
    status === KeyStatus.none && holds(held, KEY_PRINT) && holds(held, BRONZE_BAR);

/** A key handed over and since lost: neither carried nor banked. */
export const lostTheKey = (status: KeyStatusValue, ownsKey: boolean): boolean => status === KeyStatus.claimed && !ownsKey;

export const canMakeRope = (held: Holdings): boolean => holds(held, BALL_OF_WOOL, ROPE_WOOL);

export const canMakeWig = (held: Holdings): boolean => holds(held, BALL_OF_WOOL, WIG_WOOL);

/** Joe gets drunk only on the first beer and two more after it. */
export const enoughBeerForJoe = (beers: number): boolean => beers >= JOE_FIRST_BEERS + JOE_MORE_BEERS;
