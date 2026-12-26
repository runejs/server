import type { spawnedItemInteractionHandler } from '@engine/action/pipe/spawned-item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Item } from '@engine/world/items/item';
import type { WorldItem } from '@engine/world/items/world-item';
import { logger } from '@runejs/common';
import { pickupRefused } from './item-rules';

/** human_pickuptable: the hand reaching out to what lies on a table, a shelf or a counter. */
const REACH_OUT = 832;
/** From dropping the pose to the hand, the item and the sound, which come together. */
const REACH_TICKS = 1;

/** Whether the pack takes it, on its own stack or in a free slot; says so when it is full. */
const hasRoom = (player: Player, worldItem: WorldItem, itemDetails: ItemDetails): boolean => {
    const inventory = player.inventory;
    if (itemDetails.stackable) {
        const existingItemIndex = inventory.findItemIndex({ itemId: worldItem.itemId, amount: 0, data: worldItem.data });
        if (existingItemIndex !== -1) {
            const existingItem = inventory.items[existingItemIndex];
            // @TODO create new item stack
            return !existingItem || existingItem.amount + worldItem.amount < 2147483647;
        }
    }
    if (inventory.getFirstOpenSlot() !== -1) {
        return true;
    }
    // On film: video 1Sk9hDUSq9E, 3 January 2007, at 3:48; Lost City 377 the same
    player.sendMessage(`You don't have enough inventory space to hold that item.`);
    return false;
};

/** Off the ground and into the pack, with its sound. */
const take = (player: Player, worldItem: WorldItem): void => {
    worldItem.instance.despawnWorldItem(worldItem);

    const item: Item = {
        itemId: worldItem.itemId,
        amount: worldItem.amount,
        ...(worldItem.data ? { data: worldItem.data } : {}),
    };

    const addedItem = player.inventory.add(item);

    if (!addedItem) {
        logger.error(`Failed to add item ${item.itemId} to inventory for player ${player.username}`);
        return;
    }

    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, addedItem.slot, addedItem.item);
    player.playSound(soundIds.pickupItem, 3);
    worldItem.onTaken?.(player);
};

/**
 * Taken from the floor the item comes at once. One the player cannot stand on, and so reaches from beside it, lies on a table, a
 * shelf or a counter: the pose is dropped, and a tick later come the hand, the item and the sound together. So Lost City 377
 * tells them apart (pickup.rs2: pickup_obj_floor where the player stands on the item, pickup_obj_table elsewhere), and so 61 of
 * our OSRS recordings have it (research/WORLD-RULES.md, WR-2; 3128 t1049).
 */
export const handler: spawnedItemInteractionHandler = async ({ player, worldItem, itemDetails }) => {
    if (pickupRefused(player, worldItem) || !hasRoom(player, worldItem, itemDetails)) {
        return;
    }
    if (!worldItem.instance) {
        logger.error(`World item ${worldItem.itemId} has no instance`);
        return;
    }
    if (!player.position.equals(worldItem.position)) {
        player.stopAnimation();
        try {
            await player.delayManager.applyDelay(REACH_TICKS);
        } catch {
            // Gone from the world with the hand still out
            return;
        }
        // Somebody may have been quicker, or something else come into the pack
        if (worldItem.removed || !hasRoom(player, worldItem, itemDetails)) {
            return;
        }
        player.playAnimation(REACH_OUT);
    }
    take(player, worldItem);
};

export default {
    pluginId: 'rs:pickup_item',
    hooks: [
        {
            type: 'spawned_item_interaction',
            options: 'pick-up',
            handler,
            walkTo: true,
        },
    ],
};
