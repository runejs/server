import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import type { OwnedHouse } from './owned-house';
import { type Purse, moveCoins, recoverCoins } from './purses';

const COINS = 995;
/** The disk of a server that stops after so many writes, or on which one write alone fails, the `fails`th from now. */
const mockDisk = { left: Number.POSITIVE_INFINITY, fails: -1, saves: {} as Record<string, string> };
const mockOnline = new Map<string, unknown>();

jest.mock('@engine/world', () => ({ activeWorld: { findPlayer: (name: string) => mockOnline.get(name) ?? null } }));
jest.mock('@engine/world/actor/player/player-data', () => ({
    savePlayerData: ({ username, inventory, savedMetadata }: Player) => {
        if (mockDisk.fails-- === 0 || mockDisk.left <= 0) {
            return false;
        }
        mockDisk.left--;
        mockDisk.saves[username] = JSON.stringify({ inventory: inventory.items, savedMetadata });
        return true;
    },
    loadPlayerSave: (username: string) => (mockDisk.saves[username] ? JSON.parse(mockDisk.saves[username]) : null),
}));
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (gameId: number) => ({ key: `rs:${gameId}`, gameId, stackable: gameId === 995 }),
}));

const SWORD: Item = { itemId: 1277, amount: 1 };
const house = (): OwnedHouse => ({ town: 'rimmington', style: 'basic_wood', rooms: [] });

const someone = (username: string, pack: (Item | null)[], savedMetadata: Record<string, unknown>): Player => {
    const inventory = new ItemContainer(28);
    inventory.setAll(Array.from({ length: 28 }, (_, slot) => pack[slot] ?? null));
    const player = { username, inventory, savedMetadata, giveItem: (item: Item) => inventory.add(item) !== null } as unknown as Player;
    mockOnline.set(username, player);
    return player;
};
const has = ({ inventory, savedMetadata }: Player): number =>
    inventory.amount(COINS) + (savedMetadata.house?.prize ?? 0) + (savedMetadata.house?.treasure ?? 0);
const save = (player: Player): Player => {
    mockDisk.saves[player.username] = JSON.stringify({ inventory: player.inventory.items, savedMetadata: player.savedMetadata });
    return player;
};
/** The server starts again: these log in, one after the other, each as their save has them. */
const startsAgain = (...usernames: string[]): Player[] => {
    mockDisk.left = Number.POSITIVE_INFINITY;
    mockDisk.fails = -1;
    mockOnline.clear();
    return usernames.map(username => {
        const { inventory, savedMetadata } = JSON.parse(mockDisk.saves[username]);
        const player = someone(username, inventory, savedMetadata);
        recoverCoins(player);
        return player;
    });
};

describe('coins between a guest and a house, counted', () => {
    const ALL = 2_000;
    let owner: Player;
    let guest: Player;

    beforeEach(() => {
        Object.assign(mockDisk, { left: Number.POSITIVE_INFINITY, fails: -1, saves: {} });
        mockOnline.clear();
        owner = save(someone('owner', [{ itemId: COINS, amount: 700 }], { house: { ...house(), treasure: 300 } }));
        guest = save(someone('guest', [{ itemId: COINS, amount: 1_000 }], {}));
    });

    const moves: [who: string, move: () => boolean][] = [
        ['the owner fills the chest', () => moveCoins(owner, 'pack', owner, 'prize', 100)],
        ['a guest adds to it', () => moveCoins(guest, 'pack', owner, 'prize', 250)],
        ['the guest wins it', () => moveCoins(owner, 'prize', guest, 'pack', owner.savedMetadata.house.prize ?? 0)],
        ['the guest reaches the treasure', () => moveCoins(owner, 'treasure', guest, 'pack', owner.savedMetadata.house.treasure ?? 0)],
        ['the guest adds all they have', () => moveCoins(guest, 'pack', owner, 'prize', guest.inventory.amount(COINS))],
    ];
    const WRITES = 3 * (moves.length - 1);

    const plays = (steps: number): void => {
        for (const [who, move] of moves.slice(0, steps)) {
            move();
            expect([who, has(owner) + has(guest)]).toEqual([who, ALL]);
        }
    };
    const expectAllAfterStart = (...order: string[]): void => {
        const back = startsAgain(...order);
        expect(back.reduce((sum, player) => sum + has(player), 0)).toBe(ALL);
        // And a second login has nothing more to give
        const again = back.map(save).map(({ username }) => username);
        expect(startsAgain(...again).reduce((sum, player) => sum + has(player), 0)).toBe(ALL);
    };

    it.each(moves.map(([who], at) => [who, at + 1] as const))('go over whole: %s', (_, steps) => {
        plays(steps);
        [owner, guest].forEach(save);
        expect(owner.savedMetadata.houseCoinsSent ?? guest.savedMetadata.houseCoinsSent).toBeUndefined();
        expect(owner.savedMetadata.houseCoinsGot ?? guest.savedMetadata.houseCoinsGot).toBeUndefined();
        expectAllAfterStart('owner', 'guest');
    });

    it.each(Array.from({ length: WRITES + 1 }, (_, writes) => writes))(
        'are all there, and none twice, when the server stops after %d writes, whoever comes back first',
        writes => {
            for (const order of [
                ['owner', 'guest'],
                ['guest', 'owner'],
            ]) {
                for (let steps = 1; steps <= moves.length; steps++) {
                    Object.assign(mockDisk, { left: Number.POSITIVE_INFINITY, saves: {} });
                    owner = save(someone('owner', [{ itemId: COINS, amount: 700 }], { house: { ...house(), treasure: 300 } }));
                    guest = save(someone('guest', [{ itemId: COINS, amount: 1_000 }], {}));
                    mockDisk.left = writes;
                    plays(steps);
                    expectAllAfterStart(...order);
                }
            }
        },
    );

    it.each(Array.from({ length: WRITES + 3 }, (_, fails) => fails))(
        'are all there, and none twice, when write %d fails, with a save each minute between',
        fails => {
            for (let steps = 1; steps <= moves.length; steps++) {
                for (const minute of [undefined, 'owner', 'guest']) {
                    Object.assign(mockDisk, { saves: {}, fails: -1 });
                    owner = save(someone('owner', [{ itemId: COINS, amount: 700 }], { house: { ...house(), treasure: 300 } }));
                    guest = save(someone('guest', [{ itemId: COINS, amount: 1_000 }], {}));
                    // The owner's own coins are in one save: it is written before the next move needs it
                    mockDisk.fails = fails;
                    plays(steps);
                    if (minute) {
                        save(minute === 'owner' ? owner : guest);
                    }
                    expectAllAfterStart('guest', 'owner');
                }
            }
        },
    );

    it('are not taken where they are not, or do not fit', () => {
        guest.inventory.setAll(Array.from({ length: 28 }, () => ({ ...SWORD })));
        expect(moveCoins(owner, 'treasure', guest, 'pack', 300)).toBe(false);
        expect(moveCoins(owner, 'prize' satisfies Purse, guest, 'pack', 1)).toBe(false);
        expect([has(owner), has(guest)]).toEqual([1_000, 0]);
    });
});
