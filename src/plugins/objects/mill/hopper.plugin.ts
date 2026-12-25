import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';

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
    await player.delayManager.applyDelay(FILL_TICKS);

    if (player.removeFirstItem(gameId('rs:grain')) === -1) {
        return;
    }
    // With the line, a tick after the animation: OSRS cap1098, t15534 to 15535
    player.playSound(FILL_SOUND);
    // On film: video doMzNSoNalU, 29 January 2007, at 2:50; Lost City the same. The lever's reminder is OSRS's
    player.sendMessage(`You put the grain in the hopper.`);
    player.savedMetadata[MILL_GRAIN] = 1;
};

export default {
    pluginId: 'rs:grain_hopper',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: ['rs:object/2714', 'rs:object/2715', 'rs:object/2716', 'rs:object/2717'],
            itemIds: [gameId('rs:grain')],
            walkTo: true,
            handler: action,
        },
    ],
};
