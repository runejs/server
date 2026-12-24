import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';

/** Whether the player has a thing at all: on them, in hand or in the bank. A room gives back what they have lost. */
export const owns = (player: Player, item: string): boolean => {
    const id = gameId(item);
    return player.inventory.has(id) || player.equipment.has(id) || player.bank.has(id);
};

/** What comes to one who has the whole set: 500 coins (RuneHQ, 28 May 2006, of the mime's). */
export const FOR_ONE_WHO_HAS_ALL: Item = { itemId: gameId('rs:coins'), amount: 500 };

export const oneOf = <T>(things: readonly T[]): T => things[randomBetween(0, things.length - 1)];

export const single = (item: string): Item => ({ itemId: gameId(item), amount: 1 });
