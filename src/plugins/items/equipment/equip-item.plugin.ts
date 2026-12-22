import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { equipSound } from './equip-sounds';

export const handler: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot, itemDetails } = details;

    if (!itemDetails) {
        // The item is not yet configured on the server.
        player.sendMessage(`Item ${itemId} is not yet configured on the server.`);
        return;
    }

    const sound = equipSound(itemDetails);
    if (player.equipItem(itemId, itemSlot, itemDetails.equipmentData?.equipmentSlot) && sound) {
        player.playSound(sound);
    }
};

export default {
    pluginId: 'rs:equip_item',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'equip',
            handler,
            cancelOtherActions: false,
        },
    ],
};
