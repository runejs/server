import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { definePart, exchange } from '@plugins/world/two-saves';
import { type OwnedHouse, houseOf } from './owned-house';

/**
 * Where coins of a house are: in somebody's pack, or in its owner's prize chest or treasure chest, which are in the owner's save. A guest's into the one, and a
 * winner's out of either, go from one player's save to another's, and so by an exchange: made whole or not at all, wherever the server stops.
 */
export type Purse = 'pack' | 'prize' | 'treasure';

const CHESTS = 'houseChests';
definePart(CHESTS, {
    read: player => {
        const { prize, treasure } = houseOf(player) ?? {};
        return { prize, treasure };
    },
    write: (player, was) => {
        const house = houseOf(player);
        if (house) {
            const { prize, treasure } = was as Pick<OwnedHouse, 'prize' | 'treasure'>;
            setIn(house, 'prize', prize ?? 0);
            setIn(house, 'treasure', treasure ?? 0);
        }
    },
});

const setIn = (house: OwnedHouse, chest: 'prize' | 'treasure', coins: number): void => {
    if (coins > 0) {
        house[chest] = coins;
    } else {
        delete house[chest];
    }
};

const holds = (player: Player, purse: Purse): number => (purse === 'pack' ? coinsHeld(player) : (houseOf(player)?.[purse] ?? 0));
const take = (player: Player, purse: Purse, amount: number): void =>
    purse === 'pack' ? payCoins(player, amount) : setIn(houseOf(player)!, purse, holds(player, purse) - amount);
const put = (player: Player, purse: Purse, amount: number): void => {
    if (purse !== 'pack') {
        setIn(houseOf(player)!, purse, holds(player, purse) + amount);
    } else if (!player.giveItem({ itemId: gameId('rs:coins'), amount })) {
        throw new Error(`${player.username} has no room for ${amount} coins, which was to be asked before`);
    }
};
const hasRoom = (player: Player, purse: Purse, amount: number): boolean =>
    purse === 'pack' ? player.inventory.canFit({ itemId: gameId('rs:coins'), amount }) : houseOf(player) !== undefined;

/** Moves coins from one purse to another, both or neither. False, and nothing changed, where they are not there, do not fit or cannot be written down. */
export const moveCoins = (giver: Player, from: Purse, taker: Player, to: Purse, amount: number): boolean =>
    amount > 0 &&
    holds(giver, from) >= amount &&
    hasRoom(taker, to, amount) &&
    exchange(
        giver,
        taker,
        () => {
            take(giver, from, amount);
            put(taker, to, amount);
        },
        ['inventory', CHESTS],
    );
