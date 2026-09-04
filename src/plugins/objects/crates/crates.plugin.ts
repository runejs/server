import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { random } from '@engine/util/rng';
import { itemIds } from '@engine/world/config/item-ids';

export const action: objectInteractionActionHandler = details => {
    const veggies = [itemIds.onion, itemIds.grain, itemIds.cabbage];
    details.player.busy = true;
    details.player.playAnimation(827);

    const pickedItem = findItem(veggies[Math.floor(random() * veggies.length)])!;

    details.player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, details.player.inventory);

    // this used to use `setInterval` but will need rewriting to be synced with ticks
    // see https://github.com/runejs/server/issues/417
    details.player.sendMessage('[debug] see issue #417');
    // setTimeout(() => {
    //     details.player.sendMessage(`You found a ${pickedItem.name.toLowerCase()} chest!.`);
    //     details.player.playSound(2581, 7);
    //     details.player.instance.hideGameObjectTemporarily(details.object, 60);
    //     details.player.giveItem(pickedItem.gameId);
    //     details.player.busy = false;
    // }, World.TICK_LENGTH);
};

export default {
    pluginId: 'rs:crates',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [366, 357, 355],
            options: ['loot', 'search', 'examine'],
            walkTo: true,
            handler: action,
        },
    ],
};
