import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter } from '@engine/action/hook/hook-filters';
import { type ItemRef, itemNumber } from '@engine/action/hook/hook-refs';
import { nothingInteresting } from '@engine/action/nothing-interesting';
import { itemKey, itemName } from '@engine/action/unhandled';
import { settled } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import type { WorldItem } from '@engine/world/items/world-item';

/**
 * Defines an item-on-world-item action hook.
 *
 * @author jameskmonger
 */
export interface ItemOnWorldItemActionHook extends ActionHook<ItemOnWorldItemAction, itemOnWorldItemActionHandler> {
    /**
     * The item pairs being used. Both items are optional so that you can specify a single item, a pair of items, or neither.
     */
    items: { item?: ItemRef; worldItem?: ItemRef }[];
    /** Whether the player walks up to what lies there first. */
    walkTo?: boolean;
}

/**
 * The item-on-world-item action hook handler function to be called when the hook's conditions are met.
 */
export type itemOnWorldItemActionHandler = (itemOnWorldItemAction: ItemOnWorldItemAction) => void | Promise<void>;

/**
 * Details about an item-on-world-item action being performed.
 *
 * @author jameskmonger
 */
export interface ItemOnWorldItemAction {
    /**
     * The player performing the action.
     */
    player: Player;

    /**
     * The item being used.
     */
    usedItem: Item;

    /**
     * The WorldItem that the first item is being used on.
     */
    usedWithItem: WorldItem;

    /**
     * The ID of the UI widget that the item being used is in.
     */
    usedWidgetId: number;

    /**
     * The ID of the container that the item being used is in.
     */
    usedContainerId: number;

    /**
     * The slot within the container that the item being used is in.
     */
    usedSlot: number;
}

/**
 * The pipe that the game engine hands item-on-world-item actions off to.
 *
 * This will call the `item_on_world_item` action hooks, if any are registered and match the action being performed.
 *
 * Both `item` and `worldItem` are optional, but if they are provided then they must match the items in use.
 *
 * @author jameskmonger
 */
const itemOnWorldItemActionPipe = (
    player: Player,
    usedItem: Item,
    usedWithItem: WorldItem,
    usedWidgetId: number,
    usedContainerId: number,
    usedSlot: number,
): RunnableHooks<ItemOnWorldItemAction> | null => {
    if (player.delayManager.isDelayed()) {
        return null;
    }

    // Find all item on item action plugins that match this action
    let matchingHooks = getActionHooks<ItemOnWorldItemActionHook>('item_on_world_item', plugin => {
        if (questHookFilter(player, plugin)) {
            const used = usedItem.itemId;
            const usedWith = usedWithItem.itemId;

            return plugin.items.some(refs => {
                const item = refs.item === undefined ? undefined : itemNumber(refs.item);
                const worldItem = refs.worldItem === undefined ? undefined : itemNumber(refs.worldItem);
                const itemMatch = item === undefined || item === used;
                const worldItemMatch = worldItem === undefined || worldItem === usedWith;

                return itemMatch && worldItemMatch;
            });
        }

        return false;
    });

    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        nothingInteresting(
            player,
            { kind: 'item', item: usedWithItem },
            {
                kind: 'item_on_ground_item',
                target: itemKey(usedWithItem.itemId),
                name: itemName(usedWithItem.itemId),
                used: itemKey(usedItem.itemId),
                at: { x: usedWithItem.position.x, y: usedWithItem.position.y, level: usedWithItem.position.level },
            },
        );
        return null;
    }

    const action: ItemOnWorldItemAction = { player, usedItem, usedWithItem, usedWidgetId, usedContainerId, usedSlot };

    const walkToHooks = matchingHooks.filter(plugin => plugin.walkTo);
    if (walkToHooks.length > 0) {
        player.interact({
            target: { kind: 'item', item: usedWithItem },
            // What was in the slot may be gone by the time they are there
            run: () =>
                player.inventory.items[usedSlot]?.itemId === usedItem.itemId
                    ? settled(walkToHooks.map(plugin => plugin.handler?.(action)))
                    : undefined,
        });
        return null;
    }

    return { hooks: matchingHooks, action };
};

/**
 * Item-on-world-item action pipe definition.
 */
export default ['item_on_world_item', itemOnWorldItemActionPipe] as ActionPipe;
