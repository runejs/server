import type { spawnedItemInteractionHandler } from '@engine/action/pipe/spawned-item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Item } from '@engine/world/items/item';
import { logger } from '@runejs/common';
import { pickupRefused } from './item-rules';

export const handler: spawnedItemInteractionHandler = ({ player, worldItem, itemDetails }) => {
    if (pickupRefused(player, worldItem.itemId)) {
        return;
    }
    const inventory = player.inventory;
    const amount = worldItem.amount;
    let slot = -1;

    if (itemDetails.stackable) {
        const existingItemIndex = inventory.findItemIndex({ itemId: worldItem.itemId, amount: 0, data: worldItem.data });
        if (existingItemIndex !== -1) {
            const existingItem = inventory.items[existingItemIndex];
            if (existingItem && existingItem.amount + worldItem.amount >= 2147483647) {
                // @TODO create new item stack
                return;
            } else {
                slot = existingItemIndex;
            }
        }
    }

    if (slot === -1) {
        slot = inventory.getFirstOpenSlot();
    }

    if (slot === -1) {
        // On film: video 1Sk9hDUSq9E, 3 January 2007, at 3:48; Lost City 377 the same
        player.sendMessage(`You don't have enough inventory space to hold that item.`);
        return;
    }

    if (!worldItem.instance) {
        logger.error(`World item ${worldItem.itemId} has no instance`);
        return;
    }

    worldItem.instance.despawnWorldItem(worldItem);

    const item: Item = {
        itemId: worldItem.itemId,
        amount,
        ...(worldItem.data ? { data: worldItem.data } : {}),
    };

    const addedItem = inventory.add(item);

    if (!addedItem) {
        logger.error(`Failed to add item ${item.itemId} to inventory for player ${player.username}`);
        return;
    }

    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, addedItem.slot, addedItem.item);
    player.playSound(soundIds.pickupItem, 3);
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
