import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { soundIds } from '@engine/world/config/sound-ids';
import { getItemFromContainer } from '@engine/world/items/item-container';

/** What each is called as it is emptied, and what it leaves. */
const CONTAINERS: Record<string, { name: string; leaves: string }> = {
    'rs:bucket_of_milk': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:bucket_of_water': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:compost': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:super_compost': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:apple_mush': { name: 'bucket', leaves: 'rs:bucket' },
    'rs:jug_of_water': { name: 'jug', leaves: 'rs:jug' },
    'rs:bowl_of_water': { name: 'bowl', leaves: 'rs:bowl' },
    'rs:vial:water': { name: 'vial', leaves: 'rs:vial' },
    // A house's three kinds of cup, with milk and without
    'rs:cup_of_tea:7730': { name: 'cup', leaves: 'rs:empty_cup:7728' },
    'rs:cup_of_tea:7731': { name: 'cup', leaves: 'rs:empty_cup:7728' },
    'rs:cup_of_tea:7733': { name: 'cup', leaves: 'rs:porcelain_cup:7732' },
    'rs:cup_of_tea:7734': { name: 'cup', leaves: 'rs:porcelain_cup:7732' },
    'rs:cup_of_tea:7736': { name: 'cup', leaves: 'rs:porcelain_cup:7735' },
    'rs:cup_of_tea:7737': { name: 'cup', leaves: 'rs:porcelain_cup:7735' },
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
    // Recorded for a bucket in OSRS. UNVERIFIED (WA-4): the same words for a jug, a bowl and a vial of water, for compost and apple mush, and for a cup of tea; a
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
