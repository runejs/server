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

/** The numbers a hook's item references name now: resolved at every match, as a key's number may change live. */
export const itemNumbers = (refs: ItemRef | ItemRef[] | undefined): number[] =>
    list(refs)
        .map(itemNumber)
        .filter((id): id is number => id !== undefined);

/** The numbers a hook's object references name now. */
export const objectNumbers = (refs: ObjectRef | ObjectRef[] | undefined): number[] =>
    list(refs)
        .map(objectNumber)
        .filter((id): id is number => id !== undefined);
