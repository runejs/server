import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { random } from '@engine/util/rng';
import { itemIds } from '@engine/world/config/item-ids';

const SEARCH_ANIMATION = 827;
const FOUND_SOUND = 2581;
/**
 * Rummaging takes a tick, during which the player is delayed.
 */
const SEARCH_TICKS = 1;
const REFILL_TICKS = 60;
const VEGGIES = [itemIds.onion, itemIds.grain, itemIds.cabbage];

/**
 * Searching a crate turns up one vegetable; the crate is then empty for a while.
 */
export const action: objectInteractionActionHandler = async details => {
    const { player, object } = details;
    const pickedItem = findItem(VEGGIES[Math.floor(random() * VEGGIES.length)]);
    if (!pickedItem) {
        return;
    }

    player.playAnimation(SEARCH_ANIMATION);
    player.delayManager.applyDelay(SEARCH_TICKS);
    await player.tickQueue.requestTicks({ ticks: SEARCH_TICKS });

    player.sendMessage(`You found a ${pickedItem.name.toLowerCase()} chest!.`);
    player.playSound(FOUND_SOUND, 7);
    player.instance.hideGameObjectTemporarily(object, REFILL_TICKS);
    player.giveItem(pickedItem.gameId);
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
