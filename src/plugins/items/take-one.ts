import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Takes one of an item from the pack, a stack of it going down by one, and says whether there was one to take.
 * `player.removeFirstItem` empties the slot: right for a thing that lies one to a slot, but the whole stack of one that
 * does not (salt, ice coolers, fishing explosives).
 */
export const takeOne = (player: Player, itemKey: string): boolean => {
    const itemId = gameId(itemKey);
    const slot = player.inventory.findIndex(itemId);
    const held = slot === -1 ? null : player.inventory.items[slot];
    if (!held) {
        return false;
    }
    if (held.amount > 1) {
        player.inventory.set(slot, { itemId, amount: held.amount - 1 });
    } else {
        player.removeItem(slot);
    }
    return true;
};
