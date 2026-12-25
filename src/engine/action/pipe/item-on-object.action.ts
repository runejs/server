import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks, runHooks } from '@engine/action/hook/action-hook';
import { advancedNumberHookFilter, questHookFilter } from '@engine/action/hook/hook-filters';
import { type ItemRef, type ObjectRef, itemNumbers, objectNumbers } from '@engine/action/hook/hook-refs';
import { nothingInteresting } from '@engine/action/nothing-interesting';
import { objectSize } from '@engine/action/pipe/object-interaction.action';
import { itemKey, itemName } from '@engine/action/unhandled';
import { settled } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';
import type { LandscapeObject, ObjectConfig } from '@runejs/filestore';

/**
 * Defines an item-on-object action hook.
 */
export interface ItemOnObjectActionHook extends ActionHook<ItemOnObjectAction, itemOnObjectActionHandler> {
    // A single game object ID or a list of object IDs that this action applies to.
    objectIds: ObjectRef | ObjectRef[];
    // [optional] A single game item ID or a list of item IDs that this action applies to: any item when left out.
    itemIds?: ItemRef | ItemRef[];
    // Whether or not the player needs to walk to this object before performing the action.
    walkTo: boolean;
    // How many tiles away the item is used from, as an object_interaction hook's: a thing thrown at the object, say.
    // Right beside the object when omitted.
    approachRange?: number;
    // Whether the object's own script waits the arrive delay on top of the tick after arrival that scenery is used
    // on (2004Scape's p_arrivedelay): a player who walked up is held a second tick. Smelting ore at a furnace does.
    scriptArriveDelay?: boolean;
}

/**
 * The item-on-object action hook handler function to be called when the hook's conditions are met.
 */
export type itemOnObjectActionHandler = (itemOnObjectAction: ItemOnObjectAction) => void;

/**
 * Details about an item-on-object action being performed.
 */
export interface ItemOnObjectAction {
    // The player performing the action.
    player: Player;
    // The object the action is being performed on.
    object: LandscapeObject;
    // Additional details about the object that the action is being performed on.
    objectConfig: ObjectConfig;
    // The position that the game object was at when the action was initiated.
    position: Position;
    // The item being used.
    item: Item;
    // The ID of the UI widget that the item being used is in.
    itemWidgetId: number;
    // The ID of the UI container that the item being used is in.
    itemContainerId: number;
    // Whether or not this game object is an original map object or if it has been added/replaced.
    cacheOriginal: boolean;
}

/**
 * The pipe that the game engine hands item-on-object actions off to.
 * @param player
 * @param landscapeObject
 * @param objectConfig
 * @param position
 * @param item
 * @param itemWidgetId
 * @param itemContainerId
 * @param cacheOriginal
 */
const itemOnObjectActionPipe = (
    player: Player,
    landscapeObject: LandscapeObject,
    objectConfig: ObjectConfig,
    position: Position,
    item: Item,
    itemWidgetId: number,
    itemContainerId: number,
    cacheOriginal: boolean,
): RunnableHooks<ItemOnObjectAction> | null => {
    // Find all item on object action plugins that reference this location object
    let matchingHooks = getActionHooks<ItemOnObjectActionHook>('item_on_object').filter(
        plugin => questHookFilter(player, plugin) && advancedNumberHookFilter(objectNumbers(plugin.objectIds), landscapeObject.objectId),
    );
    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    // Find all item on object action plugins that reference this item
    if (matchingHooks.length !== 0) {
        matchingHooks = matchingHooks.filter(plugin => advancedNumberHookFilter(itemNumbers(plugin.itemIds), item.itemId));
    }

    if (matchingHooks.length === 0) {
        nothingInteresting(
            player,
            { kind: 'object', object: landscapeObject, position, size: objectSize(objectConfig) },
            {
                kind: 'item_on_object',
                target: String(landscapeObject.objectId),
                name: objectConfig.name ?? `object ${landscapeObject.objectId}`,
                used: itemKey(item.itemId),
                at: { x: position.x, y: position.y, level: position.level },
            },
        );
        return null;
    }

    const walkToPlugins = matchingHooks.filter(plugin => plugin.walkTo);

    if (walkToPlugins.length > 0) {
        player.interact({
            target: { kind: 'object', object: landscapeObject, position, size: objectSize(objectConfig) },
            arriveDelayTicks: walkToPlugins.some(plugin => plugin.scriptArriveDelay) ? 2 : 1,
            approachRange: walkToPlugins.find(plugin => plugin.approachRange !== undefined)?.approachRange,
            run: () =>
                settled(
                    runHooks(walkToPlugins, {
                        player,
                        object: landscapeObject,
                        objectConfig,
                        position,
                        item,
                        itemWidgetId,
                        itemContainerId,
                        cacheOriginal,
                    }),
                ),
        });

        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            object: landscapeObject,
            objectConfig,
            position,
            item,
            itemWidgetId,
            itemContainerId,
            cacheOriginal,
        },
    };
};

/**
 * Item-on-object action pipe definition.
 */
export default ['item_on_object', itemOnObjectActionPipe] as ActionPipe;
