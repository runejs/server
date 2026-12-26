import { randomUUID } from 'crypto';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { loadPlayerSave, savePlayerData } from '@engine/world/actor/player/player-data';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { type OwnedHouse, houseOf } from './owned-house';

/**
 * Coins that go from one player to another's house, or out of it: a guest's into the prize chest, a winner's out of it and out of the treasure chest. They
 * leave one save and come into another, and the server may stop between the two. So each such move has a number of its own: the giver is saved without the
 * coins and with the number, then the taker with both, then the giver without the number. A number still in a giver's save at their login says that the
 * server stopped on the way, and the taker's save says whether the coins arrived.
 */
export type Purse = 'pack' | 'prize' | 'treasure';

interface Sent {
    id: string;
    to: string;
    /** Whence they came, and go back if they never arrived. */
    purse: Purse;
    amount: number;
}
const SENT = 'houseCoinsSent';
const GOT = 'houseCoinsGot';

const COINS = 'rs:coins';

const inHouse = (key: 'prize' | 'treasure') => {
    const change = (house: OwnedHouse, by: number): void => {
        const left = (house[key] ?? 0) + by;
        if (left > 0) {
            house[key] = left;
        } else {
            delete house[key];
        }
    };
    return {
        put: (player: Player, amount: number): boolean => {
            const house = houseOf(player);
            if (house) {
                change(house, amount);
            }
            return house !== undefined;
        },
        take: (player: Player, amount: number): void => change(houseOf(player)!, -amount),
        holds: (player: Player): number => houseOf(player)?.[key] ?? 0,
    };
};
const purses = {
    pack: {
        put: (player: Player, amount: number): boolean => player.giveItem({ itemId: gameId(COINS), amount }),
        take: (player: Player, amount: number): void => payCoins(player, amount),
        holds: coinsHeld,
    },
    prize: inHouse('prize'),
    treasure: inHouse('treasure'),
} satisfies Record<
    Purse,
    { put: (player: Player, amount: number) => boolean; take: (player: Player, amount: number) => void; holds: unknown }
>;

const sentBy = ({ savedMetadata }: Player): Sent[] => savedMetadata[SENT] ?? [];
const setSent = ({ savedMetadata }: Player, sent: Sent[]): void => {
    if (sent.length) {
        savedMetadata[SENT] = sent;
    } else {
        delete savedMetadata[SENT];
    }
};
const gotBy = (savedMetadata: Record<string, unknown> | undefined): string[] => (savedMetadata?.[GOT] as string[] | undefined) ?? [];
const setGot = ({ savedMetadata }: Player, got: string[]): void => {
    if (got.length) {
        savedMetadata[GOT] = got;
    } else {
        delete savedMetadata[GOT];
    }
};

/** Moves coins from one purse to another, both or neither. False, and nothing changed, where they are not there, do not fit or cannot be written down. */
export const moveCoins = (giver: Player, from: Purse, taker: Player, to: Purse, amount: number): boolean => {
    if (amount <= 0 || purses[from].holds(giver) < amount || !purses[to].put(taker, amount)) {
        return false;
    }
    purses[from].take(giver, amount);
    if (giver === taker) {
        // One save has both
        return true;
    }
    const id = randomUUID();
    const isThis = (sent: Sent): boolean => sent.id === id;
    const forget = (): void =>
        setSent(
            giver,
            sentBy(giver).filter(sent => !isThis(sent)),
        );
    setSent(giver, [...sentBy(giver), { id, to: taker.username, purse: from, amount }]);
    setGot(taker, [...gotBy(taker.savedMetadata), id]);
    const dropMark = (): void =>
        setGot(
            taker,
            gotBy(taker.savedMetadata).filter(got => got !== id),
        );
    const giverWritten = savePlayerData(giver);
    if (!giverWritten || !savePlayerData(taker)) {
        purses[to].take(taker, amount);
        dropMark();
        purses[from].put(giver, amount);
        forget();
        if (giverWritten) {
            // Should this fail too, the number in the save has them back at the next login
            savePlayerData(giver);
        }
        return false;
    }
    forget();
    if (savePlayerData(giver)) {
        dropMark();
    }
    return true;
};

/** Has back what was on its way as the server stopped, if it never arrived; what finds no room waits for another login. */
export const recoverCoins = (player: Player): void => {
    const waiting = sentBy(player).filter(({ id, to, purse, amount }) => {
        const taker = activeWorld.findPlayer(to);
        const arrived = gotBy(taker ? taker.savedMetadata : loadPlayerSave(to)?.savedMetadata).includes(id);
        return !arrived && !purses[purse].put(player, amount);
    });
    setSent(player, waiting);
};
