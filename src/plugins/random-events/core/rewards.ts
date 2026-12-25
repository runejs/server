import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import * as data from '../../../../data/config/random-events.json';

/** Whether the player has a thing at all: on them, in hand or in the bank. A room gives back what they have lost. */
export const owns = (player: Player, item: string): boolean => {
    const id = gameId(item);
    return player.inventory.has(id) || player.equipment.has(id) || player.bank.has(id);
};

/** What comes to one who has the whole set: 500 coins (RuneHQ, 28 May 2006, of the mime's). */
export const FOR_ONE_WHO_HAS_ALL: Item = { itemId: gameId('rs:coins'), amount: 500 };

export const oneOf = <T>(things: readonly T[]): T => things[randomBetween(0, things.length - 1)];

export const single = (item: string): Item => ({ itemId: gameId(item), amount: 1 });

/**
 * What those who mean well give, by the OSRS wiki's odds of 150: the old man, the highwayman, Cap'n Hand and the certers.
 *
 * UNVERIFIED (MR-41): the odds, and that no casket is among them. tip.it (31 October 2006) has "caskets (rarely)" of the old man; no
 * source says how rarely, and Lost City 377 has him give nothing but caskets in the place of the coins, gems, talismans and halves of a
 * key that tip.it and Zybez list. A film of 2005 to 2007 with a casket given, or a count of the gifts, would settle it.
 */
const { gifts, outOf } = data.gifts;

export const giftFor = (roll: number, from: { item: string; amounts?: number[]; weight: number }[] = gifts): Item => {
    let left = roll;
    for (const gift of from) {
        left -= gift.weight;
        if (left < 0) {
            return { itemId: gameId(gift.item), amount: gift.amounts ? oneOf(gift.amounts) : 1 };
        }
    }
    throw new Error(`The gifts add up to less than ${roll + 1}.`);
};

export const aGift = (): Item => giftFor(randomBetween(0, outOf - 1));

/** One of these alone, each as likely beside the others as it is among all his gifts. */
export const aGiftOf = (...items: string[]): Item => {
    const some = gifts.filter(({ item }) => items.includes(item));
    return giftFor(randomBetween(0, some.reduce((sum, { weight }) => sum + weight, 0) - 1), some);
};
