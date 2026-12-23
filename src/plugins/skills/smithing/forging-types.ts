import type { Item } from '@engine/world/items/item';

export interface Smithable {
    /** The product and how many one make gives. */
    item: Item;
    level: number;
    experience: number;
    /** The bar and how many one make takes. */
    ingredient: Item;
    /** The metal as the product message names it: "You hammer the <metal> and make <made>." */
    metal: string;
    /** What the messages call the product ("a plate body", "fifteen arrow heads"); undefined awaits a source. */
    made?: string;
    /** What the level refusal calls it ("an Iron Platebody"); undefined awaits a source. */
    levelFailure?: string;
    /** A quest the product is behind: dart tips (The Tourist Trap) and claws (Death Plateau). */
    gate?: 'darts' | 'claws';
}
