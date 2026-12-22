import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { soundIds } from '@engine/world/config/sound-ids';
import { getItemFromContainer } from '@engine/world/items/item-container';

/** What each is called as it is emptied, and what it leaves. A fishbowl's seaweed goes with its water. */
const CONTAINERS: Record<string, { name: string; leaves: string }> = {
    'rs:bucket_of_milk': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:bucket_of_water': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:jug_of_water': { name: 'jug', leaves: 'rs:jug' },
    'rs:bowl_of_water': { name: 'bowl', leaves: 'rs:bowl' },
    'rs:vial:water': { name: 'vial', leaves: 'rs:vial' },
    'rs:fishbowl:6668': { name: 'fishbowl', leaves: 'rs:fishbowl' },
    'rs:fishbowl:6669': { name: 'fishbowl', leaves: 'rs:fishbowl' },
};

export const handler: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot } = details;

    const inventory = player.inventory;
    const item = getItemFromContainer(itemId, itemSlot, inventory);

    if (!item) {
        // The specified item was not found in the specified slot.
        return;
    }

    const container = Object.entries(CONTAINERS).find(([key]) => gameId(key) === itemId)?.[1];
    if (!container) {
        return;
    }

    inventory.remove(itemSlot);
    player.playSound(soundIds.emptyBucket);
    // Recorded for a bucket in OSRS. UNVERIFIED (WA-4): the same words for a jug, a bowl, a vial and a fishbowl of water; a
    // recording or 2005-07 video of one emptied would settle it
    player.sendMessage(`You empty the contents of the ${container.name} on the floor.`);
    player.giveItem(gameId(container.leaves));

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
            itemIds: Object.keys(CONTAINERS),
            handler,
            cancelOtherActions: false,
        },
    ],
};
