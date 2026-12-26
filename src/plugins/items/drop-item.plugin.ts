import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { itemFamilies, widgets } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Rights } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import { getItemFromContainer } from '@engine/world/items/item-container';
import { serverConfig } from '@server/game/game-server';
import { dropTakenOver } from './item-rules';

export const handler: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const inventory = player.inventory;
    const item = getItemFromContainer(itemId, itemSlot, inventory);

    if (!item) {
        // The specified item was not found in the specified slot.
        return;
    }

    if (!serverConfig.adminDropsEnabled && player.rights === Rights.ADMIN) {
        dialogue(
            [player],
            [
                text => 'Administrators are not allowed to drop items.',
                options => [
                    `Destroy the item!`,
                    [
                        execute(() => {
                            if (inventory.items[itemSlot] !== item) {
                                return;
                            }
                            inventory.remove(itemSlot);
                            player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, null);
                        }),
                    ],
                    `Bank the item!`,
                    [
                        execute(() => {
                            if (inventory.items[itemSlot] !== item || !player.bank.canFit(item, true)) {
                                return;
                            }
                            inventory.remove(itemSlot);
                            player.bank.addStacking(item);
                            player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, null);
                        }),
                    ],
                ],
            ],
        );

        return;
    }

    // An item whose content takes over its drop (a god's cape, reclaimed as it falls)
    if (dropTakenOver(player, item, itemSlot)) {
        return;
    }

    inventory.remove(itemSlot);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, null);
    player.playSound(soundIds.dropItem);
    // A used degrading piece (Barrows) breaks as it leaves the player's hands.
    player.instance.spawnWorldItem(itemFamilies.dropped(item), player.position, { owner: player, expires: 300 });
};

export default {
    pluginId: 'rs:drop_item',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'drop',
            handler,
            cancelOtherActions: false,
        },
    ],
};
