import { findItem, objectId } from '@engine/config/config-handler';

/**
 * What a hook declaration names an item or object by: its key (`rs:bucket`, `gwd:big_door_3`, `rs:object/1530` for
 * one of the game's own objects), resolved to its number when the hook is matched, so content never writes a
 * number the registries give (docs/MODS.md#numbering). A number is still taken where a table of the game's own
 * computes one; a hook declaration never spells one out (hook-refs.test checks every plugin and mod hook).
 */
export type ItemRef = string | number;
export type ObjectRef = string | number;

const list = <T>(refs: T | T[] | undefined): T[] => (refs === undefined ? [] : Array.isArray(refs) ? refs : [refs]);

/** An item reference's number now, or undefined for a key no item has. */
export const itemNumber = (ref: ItemRef): number | undefined => (typeof ref === 'number' ? ref : findItem(ref)?.gameId);

/** An object reference's number now, or undefined for a key no object has. */
export const objectNumber = (ref: ObjectRef): number | undefined => (typeof ref === 'number' ? ref : objectId(ref));

/**
 * The numbers a hook's item references name now: resolved at every match, as a key's number may change live.
 * A hook that names no items applies to any item: undefined, which the hook filters let through (an empty list
 * would let nothing through).
 */
export function itemNumbers(refs: ItemRef | ItemRef[]): number[];
export function itemNumbers(refs: ItemRef | ItemRef[] | undefined): number[] | undefined;
export function itemNumbers(refs: ItemRef | ItemRef[] | undefined): number[] | undefined {
    return refs === undefined
        ? undefined
        : list(refs)
              .map(itemNumber)
              .filter((id): id is number => id !== undefined);
}

/** The numbers a hook's object references name now; undefined, any object, for a hook that names none. */
export function objectNumbers(refs: ObjectRef | ObjectRef[]): number[];
export function objectNumbers(refs: ObjectRef | ObjectRef[] | undefined): number[] | undefined;
export function objectNumbers(refs: ObjectRef | ObjectRef[] | undefined): number[] | undefined {
    return refs === undefined
        ? undefined
        : list(refs)
              .map(objectNumber)
              .filter((id): id is number => id !== undefined);
}
