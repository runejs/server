import { type Item, type ItemData, cleanData } from '@engine/world/items/item';

/**
 * How an item is written to a player's save: its id and amount, as always, and its key, so an id can never come back
 * as a different item. A key that resolves decides the id on load; the id is what an older save, or an older server
 * reading this one, goes by.
 */
export interface SavedItem {
    itemId: number;
    amount: number;
    key?: string;
    /** What the stack carries (a durability, an inscription); absent for nearly every item, and in older saves. */
    data?: ItemData;
}

/** An item a save holds that this server could not place, kept so nothing is ever silently lost. */
export interface UnmappedItem {
    /** Where it was: `inventory`, `bank`, `equipment`, or `held:<keeper>`. */
    from: string;
    slot: number;
    saved: SavedItem;
    reason: string;
}

export interface ItemIdentity {
    /** The id a key resolves to, or undefined when no item has the key. */
    idOf(key: string): number | undefined;
    /** The key an id belongs to, or undefined when no item has the id. */
    keyOf(id: number): string | undefined;
    /**
     * An item as this server holds it: for an item whose look follows its data (a Barrows piece's stage), the id its
     * data shows, and for an older save's stage id with no data, the data that id stands for. Without it, as saved.
     */
    settle?(item: Item): Item;
}

export const toSavedItem = (item: Item, identity: ItemIdentity): SavedItem => {
    const key = identity.keyOf(item.itemId);
    const data = cleanData(item.data);
    return { itemId: item.itemId, amount: item.amount, ...(key ? { key } : {}), ...(data ? { data } : {}) };
};

export const toSavedItems = (items: (Item | null)[], identity: ItemIdentity): (SavedItem | null)[] =>
    items.map(item => (item ? toSavedItem(item, identity) : null));

/**
 * Reads a saved item list back. A key that resolves gives the item its id (it may have moved); a key that does not
 * resolve, or a keyless id no item has, is not placed: it goes to `unmapped`, with where it was, and its slot is empty.
 */
export const fromSavedItems = (
    saved: (SavedItem | null)[] | undefined,
    from: string,
    identity: ItemIdentity,
    unmapped: UnmappedItem[],
): (Item | null)[] =>
    (saved ?? []).map((entry, slot) => {
        if (!entry) {
            return null;
        }
        const data = cleanData(entry.data);
        const placed = (itemId: number): Item => {
            const item: Item = data ? { itemId, amount: entry.amount, data } : { itemId, amount: entry.amount };
            return identity.settle ? identity.settle(item) : item;
        };
        if (entry.key !== undefined) {
            const id = identity.idOf(entry.key);
            if (id === undefined) {
                unmapped.push({ from, slot, saved: entry, reason: `no item has the key ${entry.key}` });
                return null;
            }
            return placed(id);
        }
        if (identity.keyOf(entry.itemId) === undefined) {
            unmapped.push({ from, slot, saved: entry, reason: `no item has the id ${entry.itemId}` });
            return null;
        }
        return placed(entry.itemId);
    });

/** The parts of a save that hold items. */
export interface SaveItemLists {
    inventory: (SavedItem | null)[];
    bank: (SavedItem | null)[];
    equipment: (SavedItem | null)[];
    savedMetadata: { [key: string]: any };
}

const HELD = 'heldItems';
export const UNMAPPED = 'unmappedItems';

/** The save's item lists with every item's key written beside its id; the metadata's held items too. */
export const writeSaveItems = <T extends SaveItemLists>(save: T, identity: ItemIdentity): T => {
    const held = save.savedMetadata?.[HELD] as Record<string, Item[]> | undefined;
    return {
        ...save,
        inventory: toSavedItems(save.inventory, identity),
        bank: toSavedItems(save.bank, identity),
        equipment: toSavedItems(save.equipment, identity),
        savedMetadata: held
            ? {
                  ...save.savedMetadata,
                  [HELD]: Object.fromEntries(Object.entries(held).map(([keeper, items]) => [keeper, toSavedItems(items, identity)])),
              }
            : save.savedMetadata,
    };
};

/**
 * The save's item lists as this server's items. What cannot be placed is appended to the metadata's
 * `unmappedItems`, where it stays (and is saved) until someone puts it right; it is also returned, to be logged.
 */
export const readSaveItems = <T extends Partial<SaveItemLists>>(
    save: T,
    identity: ItemIdentity,
): {
    inventory: (Item | null)[];
    bank: (Item | null)[];
    equipment: (Item | null)[];
    savedMetadata: { [key: string]: any };
    unmapped: UnmappedItem[];
} => {
    const unmapped: UnmappedItem[] = [];
    const inventory = fromSavedItems(save.inventory, 'inventory', identity, unmapped);
    const bank = fromSavedItems(save.bank, 'bank', identity, unmapped);
    const equipment = fromSavedItems(save.equipment, 'equipment', identity, unmapped);
    const savedMetadata = { ...(save.savedMetadata ?? {}) };
    const held = savedMetadata[HELD] as Record<string, (SavedItem | null)[]> | undefined;
    if (held) {
        savedMetadata[HELD] = Object.fromEntries(
            Object.entries(held).map(([keeper, items]) => [
                keeper,
                fromSavedItems(items, `held:${keeper}`, identity, unmapped).filter((item): item is Item => item !== null),
            ]),
        );
    }
    if (unmapped.length) {
        savedMetadata[UNMAPPED] = [...((savedMetadata[UNMAPPED] as UnmappedItem[] | undefined) ?? []), ...unmapped];
    }
    return { inventory, bank, equipment, savedMetadata, unmapped };
};
