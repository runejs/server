import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { itemIds } from '@engine/world/config/item-ids';

const FILL_ANIMATION = 3572;
const FILL_SOUND = 2576;
/**
 * Tipping grain in takes a tick, during which the player is delayed.
 */
const FILL_TICKS = 1;

/**
 * The mill remembers, per player, how much grain sits in the hopper and how much flour waits in the bin, so
 * that the three parts of the mill (hopper, controls, bin) agree without sharing an object.
 */
export const MILL_GRAIN = 'mill-grain';
export const MILL_FLOUR = 'mill-flour';

export const action: itemOnObjectActionHandler = async details => {
    const { player } = details;
    if (player.savedMetadata[MILL_GRAIN] === 1) {
        player.sendMessage(`There is already grain in the hopper.`);
        return;
    }

    player.playAnimation(FILL_ANIMATION);
    player.playSound(FILL_SOUND, 5);
    player.delayManager.applyDelay(FILL_TICKS);
    await player.tickQueue.requestTicks({ ticks: FILL_TICKS });

    if (player.removeFirstItem(itemIds.grain) === -1) {
        return;
    }
    player.sendMessage(`You put the grain in the hopper. You should now pull the lever nearby to operate`);
    player.sendMessage(`the hopper.`);
    player.savedMetadata[MILL_GRAIN] = 1;
};

export default {
    pluginId: 'rs:grain_hopper',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: [2714, 2717],
            itemIds: [itemIds.grain],
            walkTo: true,
            handler: action,
        },
    ],
};
