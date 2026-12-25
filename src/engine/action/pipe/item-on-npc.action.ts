import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { advancedNumberHookFilter, questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import { type ItemRef, itemNumbers } from '@engine/action/hook/hook-refs';
import { nothingInteresting } from '@engine/action/nothing-interesting';
import { itemKey, itemName } from '@engine/action/unhandled';
import { settled } from '@engine/world/actor/interaction';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';

/**
 * Defines an item-on-npc action hook.
 */
export interface ItemOnNpcActionHook extends ActionHook<ItemOnNpcAction, itemOnNpcActionHandler> {
    // A single npc key or a list of npc keys that this action applies to.
    npcs: string | string[];
    // A single game item ID or a list of item IDs that this action applies to; any item when it names none.
    itemIds?: ItemRef | ItemRef[];
    // Whether or not the player needs to walk to this NPC before performing the action.
    walkTo: boolean;
    // From how many tiles away the item is used, with the NPC in sight; from beside it when absent.
    approachRange?: number;
}

/**
 * The item-on-npc action hook handler function to be called when the hook's conditions are met.
 */
export type itemOnNpcActionHandler = (itemOnNpcAction: ItemOnNpcAction) => void;

/**
 * Details about an item-on-npc action being performed.
 */
export interface ItemOnNpcAction {
    // The player performing the action.
    player: Player;
    // The NPC the action is being performed on.
    npc: Npc;
    // The position that the NPC was at when the action was initiated.
    position: Position;
    // The item being used.
    item: Item;
    // The ID of the UI widget that the item being used is in.
    itemWidgetId: number;
    // The ID of the UI container that the item being used is in.
    itemContainerId: number;
}

/**
 * The pipe that the game engine hands item-on-npc actions off to.
 * @param player
 * @param npc
 * @param position
 * @param item
 * @param itemWidgetId
 * @param itemContainerId
 */
const itemOnNpcActionPipe = (
    player: Player,
    npc: Npc,
    position: Position,
    item: Item,
    itemWidgetId: number,
    itemContainerId: number,
): RunnableHooks<ItemOnNpcAction> | null => {
    const morphedNpc = player.getMorphedNpcDetails(npc);

    // Find all item on npc action plugins that reference this npc and item
    let matchingHooks = getActionHooks<ItemOnNpcActionHook>('item_on_npc').filter(
        plugin =>
            questHookFilter(player, plugin) &&
            stringHookFilter(plugin.npcs, morphedNpc?.key || npc.key) &&
            advancedNumberHookFilter(itemNumbers(plugin.itemIds), item.itemId),
    );
    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        nothingInteresting(
            player,
            { kind: 'actor', actor: npc },
            {
                kind: 'item_on_npc',
                target: morphedNpc?.key || npc.key,
                name: morphedNpc?.name || npc.name,
                used: itemKey(item.itemId),
                at: { x: position.x, y: position.y, level: position.level },
            },
        );
        return null;
    }

    const walkToPlugins = matchingHooks.filter(plugin => plugin.walkTo);

    if (walkToPlugins.length > 0) {
        player.interact({
            target: { kind: 'actor', actor: npc },
            // A moving entity is used the cycle the player reaches it, unlike scenery (2004scape's tryInteract)
            arriveDelay: false,
            approachRange: walkToPlugins.find(plugin => plugin.approachRange !== undefined)?.approachRange,
            run: () =>
                settled(
                    walkToPlugins.map(plugin =>
                        plugin.handler?.({ player, npc, position: npc.position, item, itemWidgetId, itemContainerId }),
                    ),
                ),
        });

        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            npc,
            position,
            item,
            itemWidgetId,
            itemContainerId,
        },
    };
};

/**
 * Item-on-npc action pipe definition.
 */
export default ['item_on_npc', itemOnNpcActionPipe] as ActionPipe;
