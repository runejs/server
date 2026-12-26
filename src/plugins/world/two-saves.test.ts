import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { logger } from '@runejs/common';
import { definePart, exchange, settleExchange } from './two-saves';

/** The disk of a server that stops after so many writes, or on which one write alone fails, the `fails`th from now. */
const mockDisk = { left: Number.POSITIVE_INFINITY, fails: -1, saves: {} as Record<string, string> };

/** Who cannot be saved with everybody before an exchange. */
let mockLeftOut = '';
jest.mock('@engine/world', () => ({ activeWorld: { saveEverybody: () => ({ has: ({ username }: Player) => username !== mockLeftOut }) } }));
jest.mock('@engine/world/actor/player/player-data', () => ({
    saveAlone: ({ username, inventory, savedMetadata }: Player) => {
        if (mockDisk.fails-- === 0 || mockDisk.left <= 0) {
            return false;
        }
        mockDisk.left--;
        mockDisk.saves[username] = JSON.stringify({ inventory: inventory.items, savedMetadata });
        return true;
    },
    playerExists: (username: string) => mockDisk.saves[username] !== undefined,
    loadPlayerSave: (username: string) => {
        try {
            return JSON.parse(mockDisk.saves[username]);
        } catch {
            return null;
        }
    },
}));

const COINS = 995;
const SWORD = 1277;
/** One made while the server ran, beyond the cache's own. */
const LIVE_ITEM = 30_004;
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (gameId: number) => ({ key: `rs:${gameId}`, gameId, stackable: gameId === 995 }),
    itemIdentity: { idOf: (key: string) => Number(key.slice(3)), keyOf: (id: number) => `rs:${id}` },
}));
jest.mock('@runejs/common', () => ({
    ...jest.requireActual('@runejs/common'),
    logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));

/** Something else of a player's that changes hands: coins kept in their house. */
definePart('chest', {
    read: ({ savedMetadata }) => savedMetadata.chest ?? 0,
    write: ({ savedMetadata }, was) => (savedMetadata.chest = was),
});

const someone = (username: string, pack: (Item | null)[], savedMetadata: Record<string, unknown> = {}): Player => {
    const inventory = new ItemContainer(28);
    inventory.setAll(Array.from({ length: 28 }, (_, slot) => pack[slot] ?? null));
    const player = { username, inventory, savedMetadata } as unknown as Player;
    return Object.assign(player, { save: () => Boolean(saved(player)) });
};
const saved = (player: Player): Player => {
    mockDisk.saves[player.username] = JSON.stringify({ inventory: player.inventory.items, savedMetadata: player.savedMetadata });
    return player;
};
/** The server starts again, and these come back, in this order. */
const startsAgain = (...usernames: string[]): Record<string, Player> => {
    Object.assign(mockDisk, { left: Number.POSITIVE_INFINITY, fails: -1 });
    return Object.fromEntries(
        usernames.map(username => {
            const { inventory, savedMetadata } = JSON.parse(mockDisk.saves[username]);
            const player = someone(username, inventory, savedMetadata);
            settleExchange(player);
            // Their save of the next minute
            return [username, saved(player)];
        }),
    );
};
/** What somebody has, as one line. */
const has = ({ inventory, savedMetadata }: Player): string =>
    [COINS, SWORD, LIVE_ITEM]
        .map(id => inventory.amount(id))
        .concat(savedMetadata.chest ?? 0)
        .join(' ');

const INSCRIBED: Item = { itemId: SWORD, amount: 1, data: { durability: 700 } };
const give = (player: Player, by: number): void => {
    const slot = player.inventory.findIndex(COINS);
    const amount = (slot < 0 ? 0 : player.inventory.items[slot]!.amount) + by;
    player.inventory.set(slot < 0 ? player.inventory.getFirstOpenSlot() : slot, amount ? { itemId: COINS, amount } : null);
};
const moveItem = (from: Player, to: Player, itemId: number): void => {
    const slot = from.inventory.items.findIndex(item => item?.itemId === itemId);
    to.inventory.set(to.inventory.getFirstOpenSlot(), from.inventory.items[slot]);
    from.inventory.set(slot, null);
};

describe('an exchange between two players', () => {
    let ann: Player;
    let bob: Player;
    const begins = (): void => {
        Object.assign(mockDisk, { left: Number.POSITIVE_INFINITY, fails: -1, saves: {} });
        ann = saved(someone('ann', [INSCRIBED, { itemId: COINS, amount: 100 }], { chest: 40 }));
        bob = saved(
            someone('bob', [
                { itemId: COINS, amount: 900 },
                { itemId: LIVE_ITEM, amount: 1 },
            ]),
        );
    };
    /** Ann's sword for 500 coins and a thing of Bob's; then 50 of it back; then what is in Ann's chest, to Bob. */
    const trades: [by: () => [Player, Player], make: () => void, names?: string[]][] = [
        [
            () => [ann, bob],
            () => {
                moveItem(ann, bob, SWORD);
                moveItem(bob, ann, LIVE_ITEM);
                give(bob, -500);
                give(ann, 500);
            },
        ],
        [
            () => [bob, ann],
            () => {
                give(ann, -50);
                give(bob, 50);
            },
        ],
        [
            () => [ann, bob],
            () => {
                ann.savedMetadata.chest = 0;
                give(bob, 40);
            },
            ['inventory', 'chest'],
        ],
    ];
    /** What both have after so many of the trades: never anything between. */
    const AFTER = [
        ['100 1 0 40', '900 0 1 0'],
        ['600 0 1 40', '400 1 0 0'],
        ['550 0 1 40', '450 1 0 0'],
        ['550 0 1 0', '490 1 0 0'],
    ];
    const both = (): string[] => [has(ann), has(bob)];

    beforeEach(() => {
        jest.mocked(logger.error).mockClear();
        begins();
    });

    it('goes both ways at once, items with what they carry, and leaves no trace in either save', () => {
        trades.forEach(([who, make, names], at) => {
            expect(exchange(...who(), make, names)).toBe(true);
            expect(both()).toEqual(AFTER[at + 1]);
        });
        expect(bob.inventory.items.find(item => item?.itemId === SWORD)?.data).toEqual({ durability: 700 });
        const back = startsAgain('ann', 'bob');
        expect([has(back.ann), has(back.bob)]).toEqual(AFTER[3]);
        for (const { savedMetadata } of Object.values(back)) {
            expect([savedMetadata.exchangeMade, savedMetadata.exchangesHeard]).toEqual([undefined, undefined]);
        }
    });

    describe.each([
        ['the one who was written first comes back first', ['ann', 'bob']],
        ['the other does', ['bob', 'ann']],
    ])('when %s', (_, order) => {
        it.each(Array.from({ length: 3 * 3 + 1 }, (_each, writes) => writes))(
            'is whole or was never made, if the server stops after %d writes',
            writes => {
                mockDisk.left = writes;
                trades.forEach(([who, make, names]) => exchange(...who(), make, names));
                const back = startsAgain(...order);
                // The second write of an exchange decides it
                expect([has(back.ann), has(back.bob)]).toEqual(AFTER[Math.floor((writes + 1) / 3)]);
                const again = startsAgain(...order);
                expect([has(again.ann), has(again.bob)]).toEqual(AFTER[Math.floor((writes + 1) / 3)]);
            },
        );

        it.each(Array.from({ length: 3 * 3 + 3 }, (_each, fails) => fails))(
            'is whole or was never made, if write %d fails, in the world and after it stops at any moment',
            fails => {
                for (let stops = 1; stops <= trades.length; stops++) {
                    for (const minute of [[], ['ann'], ['bob'], ['ann', 'bob']]) {
                        begins();
                        mockDisk.fails = fails;
                        const made = trades.slice(0, stops).filter(([who, make, names]) => {
                            const before = both();
                            const done = exchange(...who(), make, names);
                            if (!done) {
                                expect(both()).toEqual(before);
                            }
                            return done;
                        });
                        const inTheWorld = both();
                        minute.forEach(name => saved(name === 'ann' ? ann : bob));
                        expect(made.length).toBeGreaterThanOrEqual(stops - 1);
                        const back = startsAgain(...order);
                        // Nothing was done but these exchanges, each written as it was made: so what comes back is what there was
                        expect([has(back.ann), has(back.bob)]).toEqual(inTheWorld);
                    }
                }
            },
        );
    });

    it.each(['ann', 'bob'])('is not begun where %s cannot be saved before it', name => {
        mockLeftOut = name;
        const [who, make] = trades[0];
        expect(exchange(...who(), make)).toBe(false);
        mockLeftOut = '';
        expect(both()).toEqual(AFTER[0]);
    });

    it('is undone where the making of it fails', () => {
        const fails = (): void => {
            give(ann, -100);
            throw new Error('they have none');
        };
        expect(() => exchange(ann, bob, fails)).toThrow('they have none');
        expect(both()).toEqual(AFTER[0]);
        expect(ann.savedMetadata.exchangeMade).toBeUndefined();
    });

    it('is taken to have been made where the other save cannot be read: nothing is there twice', () => {
        mockDisk.left = 2;
        const [who, make] = trades[0];
        exchange(...who(), make);
        mockDisk.saves.bob = '{ half a';
        const back = startsAgain('ann');
        expect(has(back.ann)).toBe(AFTER[1][0]);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("bob's save cannot be read"));
    });

    it('of one with themselves is only done', () => {
        mockDisk.left = 0;
        expect(exchange(ann, ann, () => give(ann, 5))).toBe(true);
        expect(ann.inventory.amount(COINS)).toBe(105);
    });
});
