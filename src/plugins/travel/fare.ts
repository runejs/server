import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { ItemContainer } from '@engine/world/items/item-container';

/** The coins the player carries. */
export const coinsHeld = (player: Player): number => player.inventory.amount(gameId('rs:coins'));

/** Takes `amount` coins from the player's stack, in the pack unless said otherwise; the caller has checked they are there. */
export const payCoins = (player: Player, amount: number, from: ItemContainer = player.inventory): void => {
    const coins = gameId('rs:coins');
    const slot = from.findIndex(coins);
    const stack = from.items[slot];
    if (!stack || stack.amount < amount) {
        throw new Error(`${player.username} was asked ${amount} coins without having them`);
    }
    from.set(slot, stack.amount === amount ? null : { itemId: coins, amount: stack.amount - amount });
};

/**
 * Takes exactly these, or nothing: for what a script takes after a box, behind which the player may have dropped it. Without them it
 * throws, as {@link payCoins} does, which ends the conversation there.
 */
export const takeExactly = (player: Player, ...wanted: [itemKey: string, amount: number][]): void => {
    for (const [key, amount] of wanted) {
        if (player.inventory.amount(gameId(key)) < amount) {
            throw new Error(`${player.username} was asked for ${amount} of ${key} without carrying them`);
        }
    }
    wanted.forEach(([key, amount]) => takeItems(player, gameId(key), amount));
};

/** Takes up to `most` of an item from the player (2004Scape's inv_del), and says how many were taken. */
export const takeItems = (player: Player, itemId: number, most: number): number => {
    let taken = 0;
    while (taken < most && player.inventory.has(itemId)) {
        const slot = player.inventory.findIndex(itemId);
        const stack = player.inventory.items[slot]!;
        const take = Math.min(stack.amount, most - taken);
        player.inventory.set(slot, stack.amount === take ? null : { itemId, amount: stack.amount - take });
        taken += take;
    }
    return taken;
};
