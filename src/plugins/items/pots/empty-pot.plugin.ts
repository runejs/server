import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { soundIds } from '@engine/world/config/sound-ids';
import { getItemFromContainer } from '@engine/world/items/item-container';

export const action: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot } = details;

    const inventory = player.inventory;
    const item = getItemFromContainer(itemId, itemSlot, inventory);

    if (!item) {
        // The specified item was not found in the specified slot.
        return;
    }

    inventory.remove(itemSlot);
    player.playSound(soundIds.potContentModified, 5);
    player.giveItem(gameId('rs:pot'));
};

export default {
    pluginId: 'rs:empty_pot',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'empty',
            itemIds: [gameId('rs:pot_of_flour')],
            handler: action,
            cancelOtherActions: false,
        },
    ],
};
