import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/** How long an item that did not fit lies for the player alone. */
const DROPPED_TICKS = 200;

/**
 * Gives an item, or puts it on the ground under the player for them when it does not fit: what the game does with
 * whatever a script gives without checking for room (Lost City engine-377, InvOps.ts INV_ADD: the overflow is added to
 * the floor for the player for 200 ticks). `player.giveItem` alone loses it.
 */
export const giveOrDrop = (player: Player, item: Item): void => {
    if (!player.giveItem(item)) {
        player.instance.spawnWorldItem(item, player.position.copy(), { owner: player, expires: DROPPED_TICKS });
    }
};
