import type { Item } from '@engine/world/items/item';

export interface Bar {
    barId: number;
    quest?: string;
    requiredLevel: number;
    ingredients: Item[];
    experience: number;
    /** Mesbox when the Smithing level is too low; undefined awaits a source. */
    levelFailure?: string;
    /**
     * Mesbox when the ores are missing. Lost City 377 has one only for the two-ore bars (bronze, steel and up), as
     * its ore-on-furnace flow could not reach a one-ore bar without its ore; undefined awaits a source.
     */
    processFailure?: string;
    /** Chat message as the ores go in, with the furnace animation and sound; undefined awaits a source. */
    processMessage?: string;
    /** Chat message as the bar comes out; undefined awaits a source. */
    productMessage?: string;
    /** Said when a batch asked for outlasts the ore. */
    outOfOre?: string;
}

export interface Smeltable {
    takesInput: boolean;
    count: number;
    bar: Bar;
}
