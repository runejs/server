import { findItem, itemMap, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ParentWidget, StaticItemWidget, WidgetBase } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';

/**
 * What one stack carries beyond its id and amount; absent for nearly every item. Whatever changes how the item looks
 * changes its id as well (see item-families.ts): the client is only ever told ids. Only what content uses is here:
 * a field is added with the first thing that needs it (a quest item with its own name is its own item, cloned).
 */
export interface ItemData {
    /** A degrading item's points left (Barrows: 1000 when fresh, 0 broken). Absent: never used. */
    durability?: number;
    /** How often it can still be used (the skull sceptre: 5 when whole). Absent: never used. */
    charges?: number;
}

export const ITEM_DATA_FIELDS: readonly (keyof ItemData)[] = ['durability', 'charges'];

/** The most of one item a stack can hold, as the client's int. */
export const MAX_STACK = 2 ** 31 - 1;

export interface Item {
    itemId: number;
    amount: number;
    data?: ItemData;
}

/** Whether two stacks carry the same data: no data and an empty one are the same. Stacks merge only if so. */
export const sameData = (a: ItemData | undefined, b: ItemData | undefined): boolean =>
    ITEM_DATA_FIELDS.every(field => (a?.[field] ?? undefined) === (b?.[field] ?? undefined));

/** The data with its empty fields gone; undefined when nothing is left, so plain items stay `{ itemId, amount }`. */
export const cleanData = (data: ItemData | undefined): ItemData | undefined => {
    if (!data) {
        return undefined;
    }
    const kept = Object.fromEntries(ITEM_DATA_FIELDS.filter(field => data[field] !== undefined).map(field => [field, data[field]]));
    return Object.keys(kept).length ? (kept as ItemData) : undefined;
};

function itemInventoryOptions(itemId: number): string[] {
    return findItem(itemId)?.inventoryOptions ?? [];
}
// TODO: Move to the filestore
function IsParentWidget(widget: WidgetBase): widget is ParentWidget {
    return 'children' in widget;
}

// TODO: Move to the filestore
function IsStaticItemWidget(widget: WidgetBase): widget is StaticItemWidget {
    return 'items' in widget;
}

export const getItemOptions = (itemId: number, widget: { widgetId: number; containerId: number }): string[] => {
    const widgetDefinition = filestore.widgetStore.decodeWidget(widget.widgetId) as WidgetBase;

    if (widget.widgetId === widgets.inventory.widgetId) {
        return itemInventoryOptions(itemId);
    }

    let optionsWidget: StaticItemWidget | null = null;
    if (IsStaticItemWidget(widgetDefinition) && widgetDefinition.options && !widget.containerId) {
        optionsWidget = widgetDefinition;
    }

    if (IsParentWidget(widgetDefinition)) {
        const widgetChild = widgetDefinition.children[widget.containerId];
        if (IsStaticItemWidget(widgetChild)) {
            optionsWidget = widgetChild;
        }
    }

    if (!optionsWidget || !optionsWidget.items || !optionsWidget.options) {
        return itemInventoryOptions(itemId);
    }

    // One that shows its items' own options (a puzzle box's pieces, as the pack) has the client fill in what it names none for itself
    const own = optionsWidget.isInventory ? itemInventoryOptions(itemId) : [];
    return optionsWidget.options.map((option, index) => option ?? own[index]);
};

export const getItemOption = (itemId: number, optionNumber: number, widget: { widgetId: number; containerId: number }): string => {
    const named = getItemOptions(itemId, widget)[optionNumber - 1]?.toLowerCase();
    let option = named === undefined || named === 'hidden' ? 'option-' + optionNumber : named;

    option = option.replace(/ /g, '-');
    if (['wield', 'wear', 'equip'].find(s => s === option)) {
        option = 'equip';
    }
    return option;
};

/**
 * The id of an item given as an id, a key, or an Item.
 */
export function parseItemId(item: number | string | Item): number {
    if (typeof item === 'string') {
        return gameId(item);
    }
    return typeof item !== 'number' ? item.itemId : item;
}

/**
 * The id of the note for an item, or -1 when it cannot be noted. A note is `<key>:noted`, derived by the loader
 * from `noted` in the item's cache block.
 */
export function toNote(item: number | Item): number {
    const base = findItem(parseItemId(item));
    const note = base ? itemMap[`${base.key}:noted`] : undefined;
    return note ? note.gameId : -1;
}

export function fromNote(item: number | Item): number {
    const notedItem = findItem(parseItemId(item));
    return notedItem?.bankNoteId ?? -1;
}
