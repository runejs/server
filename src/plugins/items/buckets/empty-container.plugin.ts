import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { soundIds } from '@engine/world/config/sound-ids';
import { getItemFromContainer } from '@engine/world/items/item-container';

export const handler: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot } = details;

    const inventory = player.inventory;
    const item = getItemFromContainer(itemId, itemSlot, inventory);

    if (!item) {
        // The specified item was not found in the specified slot.
        return;
    }

    inventory.remove(itemSlot);
    player.playSound(soundIds.emptyBucket);
    switch (itemId) {
        case gameId('rs:jug_of_water'):
            player.giveItem(gameId('rs:jug'));
            break;
        case gameId('rs:bowl_of_water'):
            player.giveItem(gameId('rs:bowl'));
            break;
        case gameId('rs:vial:water'):
            player.giveItem(gameId('rs:vial'));
            break;
        default:
            player.giveItem(gameId('rs:bucket'));
            break;
    }

    // @TODO only update necessary slots
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, inventory);
};

export default {
    pluginId: 'rs:empty_container',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'empty',
            itemIds: [
                gameId('rs:bucket_of_milk'),
                gameId('rs:bucket_of_water'),
                gameId('rs:jug_of_water'),
                gameId('rs:bowl_of_water'),
                gameId('rs:vial:water'),
            ],
            handler,
            cancelOtherActions: false,
        },
    ],
};
