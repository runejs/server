import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { numberHookFilter, questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import { type ItemRef, itemNumbers } from '@engine/action/hook/hook-refs';
import { itemKey, itemName, reportUnhandled } from '@engine/action/unhandled';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';

/**
 * Defines an item action hook.
 */
export interface ItemInteractionActionHook extends ActionHook<ItemInteractionAction, itemInteractionActionHandler> {
    // A single game item ID or a list of item IDs that this action applies to.
    itemIds?: ItemRef | ItemRef[];
    // The windows that this action applies to: the pack alone unless it names any.
    widgets?: { widgetId: number; containerId: number } | { widgetId: number; containerId: number }[];
    // A single option name or a list of option names that this action applies to.
    options?: string | string[];
    // Whether or not this item action should cancel other running or queued actions.
    cancelOtherActions?: boolean;
}

/**
 * The item action hook handler function to be called when the hook's conditions are met. A hook declared `mayPass`
 * may return (or resolve to) PASS to hand the action to the next matching hook.
 */
export type itemInteractionActionHandler = (itemInteractionAction: ItemInteractionAction) => unknown;

/**
 * Details about an item action being performed.
 */
export interface ItemInteractionAction {
    // The player performing the action.
    player: Player;
    // The ID of the item being interacted with.
    itemId: number;
    // The container slot that the item being interacted with is in.
    itemSlot: number;
    // The ID of the UI widget that the item is in.
    widgetId: number;
    // The ID of the UI container that the item is in.
    containerId: number;
    // Additional details about the item.
    itemDetails: ItemDetails;
    // The option that the player used (ie "equip"  or "drop").
    option: string;
}

/**
 * The pipe that the game engine hands item actions off to.
 * @param player
 * @param itemId
 * @param slot
 * @param widgetId
 * @param containerId
 * @param option
 */
const itemInteractionActionPipe = (
    player: Player,
    itemId: number,
    slot: number,
    widgetId: number,
    containerId: number,
    option: string,
): RunnableHooks<ItemInteractionAction> | null => {
    const playerWidget = Object.values(player.interfaceState.widgetSlots).find(widget => widget && widget.widgetId === widgetId);

    if (playerWidget && playerWidget.fakeWidget != undefined) {
        widgetId = playerWidget.fakeWidget;
    }

    // Find all object action plugins that reference this location object
    let matchingHooks = getActionHooks<ItemInteractionActionHook>('item_interaction', plugin => {
        if (!questHookFilter(player, plugin)) {
            return false;
        }

        if (plugin.itemIds !== undefined) {
            if (!numberHookFilter(itemNumbers(plugin.itemIds), itemId)) {
                return false;
            }
        }

        if (plugin.widgets !== undefined) {
            if (Array.isArray(plugin.widgets)) {
                let found = false;
                for (const widget of plugin.widgets) {
                    if (widget.widgetId === widgetId && widget.containerId === containerId) {
                        found = true;
                        break;
                    }
                }

                if (!found) {
                    return false;
                }
            } else {
                if (plugin.widgets.widgetId !== widgetId || plugin.widgets.containerId !== containerId) {
                    return false;
                }
            }
        } else if (widgetId !== widgets.inventory.widgetId || containerId !== widgets.inventory.containerId) {
            // One that names no window is for a thing in the pack, and whether it is there has been asked
            return false;
        }

        if (plugin.options !== undefined) {
            if (!stringHookFilter(plugin.options, option)) {
                return false;
            }
        }
        return true;
    });

    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        player.sendMessage('Nothing interesting happens.');
        reportUnhandled(player, { kind: 'item', target: itemKey(itemId), name: itemName(itemId), option });
        return null;
    }

    const itemDetails = findItem(itemId);

    if (!itemDetails) {
        logger.error(`Item ${itemId} not registered on the server [item-interaction action pipe]`);
        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            itemId,
            itemSlot: slot,
            widgetId,
            containerId,
            itemDetails,
            option,
        },
    };
};

/**
 * Item action pipe definition.
 */
export default ['item_interaction', itemInteractionActionPipe] as ActionPipe;
