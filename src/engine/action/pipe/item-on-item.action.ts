import { type ItemRef, itemNumber } from '@engine/action/hook/hook-refs';
import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter } from '@engine/action/hook/hook-filters';
import { itemKey, itemName, reportUnhandled } from '@engine/action/unhandled';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/**
 * Defines an item-on-item action hook.
 */
export interface ItemOnItemActionHook extends ActionHook<ItemOnItemAction, itemOnItemActionHandler> {
    // The item pairs being used. Each item can be used on the other, so item order does not matter.
    items: { item1: ItemRef; item2?: ItemRef }[];
}

/**
 * The item-on-item action hook handler function to be called when the hook's conditions are met.
 */
export type itemOnItemActionHandler = (itemOnItemAction: ItemOnItemAction) => void;

/**
 * Details about an item-on-item action being performed.
 */
export interface ItemOnItemAction {
    // The player performing the action.
    player: Player;
    // The item being used.
    usedItem: Item;
    // The item that the first item is being used on.
    usedWithItem: Item;
    // The container slot that the item being used is in.
    usedSlot: number;
    // The container slot that the second item is in.
    usedWithSlot: number;
    // The ID of the UI widget that the item being used is in.
    usedWidgetId: number;
    // The ID of the UI widget that the second item is in.
    usedWithWidgetId: number;
}

/**
 * The pipe that the game engine hands item-on-item actions off to.
 * @param player
 * @param usedItem
 * @param usedSlot
 * @param usedWidgetId
 * @param usedWithItem
 * @param usedWithSlot
 * @param usedWithWidgetId
 */
const itemOnItemActionPipe = (
    player: Player,
    usedItem: Item,
    usedSlot: number,
    usedWidgetId: number,
    usedWithItem: Item,
    usedWithSlot: number,
    usedWithWidgetId: number,
): RunnableHooks<ItemOnItemAction> | null => {
    if (player.delayManager.isDelayed()) {
        return null;
    }

    // Find all item on item action plugins that match this action
    let matchingHooks = getActionHooks<ItemOnItemActionHook>('item_on_item', plugin => {
        if (questHookFilter(player, plugin)) {
            const used = usedItem.itemId;
            const usedWith = usedWithItem.itemId;

            return plugin.items.some(refs => {
                const item1 = itemNumber(refs.item1);
                const item2 = refs.item2 === undefined ? undefined : itemNumber(refs.item2);
                if (item2) {
                    return (item1 === used && item2 === usedWith) || (item1 === usedWith && item2 === used);
                }

                return item1 === used || item1 === usedWith;
            });
        }

        return false;
    });

    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        player.sendMessage('Nothing interesting happens.');
        reportUnhandled(player, {
            kind: 'item_on_item',
            target: itemKey(usedWithItem.itemId),
            name: itemName(usedWithItem.itemId),
            used: itemKey(usedItem.itemId),
        });
        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            usedItem,
            usedWithItem,
            usedSlot,
            usedWithSlot,
            usedWidgetId: usedWidgetId,
            usedWithWidgetId: usedWithWidgetId,
        },
    };
};

/**
 * Item-on-item action pipe definition.
 */
export default ['item_on_item', itemOnItemActionPipe] as ActionPipe;
