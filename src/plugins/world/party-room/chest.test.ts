import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PASS } from '@engine/action/hook/action-hook';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { holdItems, itemsHeldBy, keepersOf } from '@plugins/world/held-items';
import { logger } from '@runejs/common';
import { CHEST_WINDOW, deposits, giveOffer, hasPickedUp, recoverGift, withdraws } from './chest';
import { CHEST_SIZE, PartyChest } from './chest-file';

/**
 * The disk of a server that can stop between any two writes: after the last that gets through nothing is written any more. Or one write
 * alone fails, the `fails`th from now, and those behind it get through. Or the world's files are `shut` and only the saves get through.
 */
const mockDisk = { folder: '', left: Number.POSITIVE_INFINITY, fails: -1, shut: false, saves: {} as Record<string, string> };

const mockWrites = (): boolean => {
    if (mockDisk.fails-- === 0) {
        return false;
    }
    if (mockDisk.left <= 0) {
        return false;
    }
    mockDisk.left--;
    return true;
};

jest.mock('fs', () => {
    const fs = jest.requireActual('fs');
    return {
        ...fs,
        renameSync: (from: string, to: string) => {
            if (mockDisk.shut || !mockWrites()) {
                throw new Error('the server has stopped');
            }
            fs.renameSync(from, to);
        },
    };
});

jest.mock('@engine/world/actor/player/player-data', () => ({
    saveDirectory: () => mockDisk.folder,
    loadPlayerSave: (username: string) => (mockDisk.saves[username] ? JSON.parse(mockDisk.saves[username]) : null),
}));

const COINS = 995;
const SWORD = 1277;
const LOBSTER = 379;
/** One made while the server ran, beyond the cache's own. */
const LIVE_ITEM = 30_004;
/** What this server knows, by key; a test may take one away. */
const mockKnown = new Set([COINS, SWORD, LOBSTER, LIVE_ITEM]);

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    widgets: { inventory: { widgetId: 149, containerId: 0 }, trade: {} },
    findItem: (gameId: number) => ({ key: `rs:${gameId}`, gameId, stackable: gameId === 995 }),
    itemIdentity: {
        idOf: (key: string) => (mockKnown.has(Number(key.slice(3))) ? Number(key.slice(3)) : undefined),
        keyOf: (id: number) => (mockKnown.has(id) ? `rs:${id}` : undefined),
    },
}));

jest.mock('@runejs/common', () => ({
    ...jest.requireActual('@runejs/common'),
    logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));

const SWORD_ITEM: Item = { itemId: SWORD, amount: 1 };
const PACK = 28;
const OFFER = 'party:offer';
const FILE = () => join(mockDisk.folder, 'world', 'party-room.json');

const someone = (username: string, pack: (Item | null)[] = [], savedMetadata: Record<string, unknown> = {}): Player => {
    const inventory = new ItemContainer(PACK);
    inventory.setAll(Array.from({ length: PACK }, (_, slot) => pack[slot] ?? null));
    const player = { username, inventory, savedMetadata };
    return Object.assign(player, {
        // One write: everybody's saves are decided by one
        save: () => {
            if (!mockWrites()) {
                return false;
            }
            mockDisk.saves[username] = JSON.stringify({ inventory: inventory.items, savedMetadata: player.savedMetadata });
            return true;
        },
    }) as unknown as Player;
};
const offers = (player: Player, ...items: Item[]): Player => {
    holdItems(player, OFFER, items);
    return player;
};
/** The server starts again: the chest as its file has it, and the player as their save does. */
const startsAgain = (...usernames: string[]): { chest: PartyChest; players: Player[] } => {
    mockDisk.left = Number.POSITIVE_INFINITY;
    mockDisk.fails = -1;
    const chest = new PartyChest();
    const players = usernames.map(username => {
        const { inventory, savedMetadata } = JSON.parse(mockDisk.saves[username]);
        const player = someone(username, inventory, savedMetadata);
        recoverGift(player, chest);
        return player;
    });
    return { chest, players };
};
const sum = (items: readonly (Item | null)[], id: number): number =>
    items.reduce((total, item) => total + (item?.itemId === id ? item.amount : 0), 0);
const has = (player: Player, id: number): number =>
    sum(player.inventory.items, id) + keepersOf(player).reduce((total, keeper) => total + sum(itemsHeldBy(player, keeper), id), 0);

describe('the Party Drop Chest', () => {
    beforeEach(() => {
        mockDisk.folder = mkdtempSync(join(tmpdir(), 'party-chest-'));
        mockDisk.left = Number.POSITIVE_INFINITY;
        mockDisk.fails = -1;
        mockDisk.shut = false;
        mockDisk.saves = {};
        jest.mocked(logger.error).mockClear();
    });
    afterEach(() => rmSync(mockDisk.folder, { recursive: true, force: true }));

    const saved = (player: Player): Player => {
        mockDisk.saves[player.username] = JSON.stringify({ inventory: player.inventory.items, savedMetadata: player.savedMetadata });
        return player;
    };

    // Accept writes four times: the giver, the chest, the giver, the chest
    it.each([0, 1, 2, 3, 4])('has a gift once and no more, whenever the server stops: after %d writes', writes => {
        new PartyChest();
        const giver = saved(
            offers(someone('giver', [{ itemId: LOBSTER, amount: 1 }]), { itemId: COINS, amount: 500 }, { itemId: SWORD, amount: 1 }),
        );
        const chest = new PartyChest();
        mockDisk.left = writes;
        giveOffer(giver, chest);

        const { chest: after, players } = startsAgain('giver');
        for (const [id, all] of [
            [COINS, 500],
            [SWORD, 1],
            [LOBSTER, 1],
        ]) {
            expect([id, sum(after.items, id) + has(players[0], id)]).toEqual([id, all]);
        }
        // The chest has it from its own write on
        expect(sum(after.items, COINS)).toBe(writes >= 2 ? 500 : 0);

        // And a second start, and a second login, change nothing
        const again = startsAgain('giver');
        expect(sum(again.chest.items, COINS) + has(again.players[0], COINS)).toBe(500);
    });

    // The finder, and the chest: two writes, after the one that let it fall
    it.each([0, 1, 2])(
        'has what fell from a balloon once and no more, whenever the server stops: %d writes after it is picked up',
        writes => {
            const chest = new PartyChest();
            chest.receive([{ itemId: COINS, amount: 500 }], chest.number(), 'giver');
            const finder = saved(someone('finder'));
            const number = chest.letFall(0, 200, 'finder')!;
            expect(sum(chest.items, COINS)).toBe(300);
            mockDisk.left = writes;
            finder.inventory.set(0, { itemId: COINS, amount: 200 });
            hasPickedUp(finder, chest, number);

            const { chest: after, players } = startsAgain('finder');
            expect(sum(after.items, COINS) + has(players[0], COINS)).toBe(500);
            expect(has(players[0], COINS)).toBe(writes >= 1 ? 200 : 0);
        },
    );

    it.each([0, 1, 2, 3])('goes by the one who took it, when it fell for another: %d writes on', writes => {
        const chest = new PartyChest();
        chest.receive([{ itemId: SWORD, amount: 1 }], chest.number(), 'giver');
        saved(someone('first'));
        const second = saved(someone('second'));
        const number = chest.letFall(0, 1, 'first')!;
        mockDisk.left = writes;
        second.inventory.set(0, { itemId: SWORD, amount: 1 });
        hasPickedUp(second, chest, number);

        const { chest: after, players } = startsAgain('first', 'second');
        expect(sum(after.items, SWORD) + has(players[0], SWORD) + has(players[1], SWORD)).toBe(1);
    });

    it('has it once when its finder could not be saved, handed it on, and everybody was saved after', () => {
        const chest = new PartyChest();
        chest.receive([{ itemId: SWORD, amount: 1 }], chest.number(), 'giver');
        const finder = saved(someone('finder'));
        const friend = saved(someone('friend'));
        const number = chest.letFall(0, 1, 'finder')!;
        mockDisk.fails = 0;
        finder.inventory.set(0, { itemId: SWORD, amount: 1 });
        hasPickedUp(finder, chest, number);
        expect(chest.isLying(number)).toBe(true);
        finder.inventory.set(0, null);
        friend.inventory.set(0, { itemId: SWORD, amount: 1 });
        saved(finder);
        saved(friend);

        const { chest: after, players } = startsAgain('finder', 'friend');
        expect([sum(after.items, SWORD), has(players[0], SWORD), has(players[1], SWORD)]).toEqual([0, 0, 1]);
    });

    it('takes back what lay on the floor as the server stopped, and forgets what nobody wanted', () => {
        const chest = new PartyChest();
        chest.receive(
            [
                { itemId: SWORD, amount: 1 },
                { itemId: LOBSTER, amount: 1 },
            ],
            chest.number(),
            'giver',
        );
        chest.noLongerLies(chest.letFall(1, 1, 'finder')!);
        chest.letFall(0, 1, 'finder');
        expect(chest.count).toBe(0);
        const { chest: after } = startsAgain();
        expect([sum(after.items, SWORD), sum(after.items, LOBSTER)]).toEqual([1, 0]);
    });

    it('gives an offer back to whoever left the world with it, and holds on to what does not fit', () => {
        saved(
            offers(
                someone('giver', Array(PACK - 1).fill({ itemId: LOBSTER, amount: 1 })),
                { itemId: SWORD, amount: 1 },
                { itemId: SWORD, amount: 1 },
            ),
        );
        const { players } = startsAgain('giver');
        expect([sum(players[0].inventory.items, SWORD), itemsHeldBy(players[0], OFFER).length]).toEqual([1, 1]);
        // Room made, the next login brings the other
        players[0].inventory.set(0, null);
        saved(players[0]);
        expect(sum(startsAgain('giver').players[0].inventory.items, SWORD)).toBe(2);
    });

    it("moves as many as fit the offer's row of eight, and back, by the options of the window", () => {
        const told: string[] = [];
        const player = Object.assign(someone('ann', [...Array(9).fill(SWORD_ITEM), { itemId: COINS, amount: 5_000 }]), {
            sendMessage: (line: string) => told.push(line),
            interfaceState: { widgetOpen: (_: string, widgetId: number) => widgetId === CHEST_WINDOW.widgetId },
            outgoingPackets: { sendUpdateAllWidgetItems: () => undefined },
        }) as unknown as Player;
        const picks = (handler: typeof deposits, itemSlot: number, itemId: number, option: string): void =>
            void handler({ player, itemSlot, itemId, option } as Parameters<typeof deposits>[0]);
        const lie = (): number[] => [sum(player.inventory.items, SWORD), itemsHeldBy(player, OFFER).length];
        picks(deposits, 0, SWORD, 'deposit-all');
        expect(lie()).toEqual([1, 8]);
        picks(deposits, 9, COINS, 'deposit-all');
        expect([told, sum(player.inventory.items, COINS)]).toEqual([['You must accept the current items before adding any more.'], 5_000]);
        picks(withdraws, 2, SWORD, 'withdraw-5');
        expect(lie()).toEqual([6, 3]);
        picks(deposits, 9, COINS, 'deposit-all');
        expect(sum(itemsHeldBy(player, OFFER), COINS)).toBe(5_000);
        // The pack beside the chest is the one beside the bank, too: with the chest shut the click is the bank's
        player.interfaceState.widgetOpen = () => false;
        expect(deposits({ player, itemSlot: 0, itemId: SWORD, option: 'deposit-all' } as Parameters<typeof deposits>[0])).toBe(PASS);
    });

    it('takes what it has room for, up to 216, and leaves the rest an offer', () => {
        const chest = new PartyChest();
        chest.receive(Array(CHEST_SIZE - 1).fill({ itemId: LOBSTER, amount: 1 }), chest.number(), 'giver');
        const giver = offers(someone('giver'), { itemId: SWORD, amount: 1 }, { itemId: SWORD, amount: 1 });
        expect(giveOffer(giver, chest)).toBe(true);
        expect([chest.count, itemsHeldBy(giver, OFFER)]).toEqual([CHEST_SIZE, [{ itemId: SWORD, amount: 1 }]]);
        // The 217th
        expect(giveOffer(giver, chest)).toBe(false);
        expect([chest.count, has(giver, SWORD)]).toEqual([CHEST_SIZE, 1]);
    });

    it('takes and gives an item made while the server ran, and keeps one it does not know until it does', () => {
        const chest = new PartyChest();
        giveOffer(offers(someone('giver'), { itemId: LIVE_ITEM, amount: 1 }), chest);
        mockKnown.delete(LIVE_ITEM);
        expect(new PartyChest().count).toBe(0);
        expect(new PartyChest().count).toBe(0);
        mockKnown.add(LIVE_ITEM);
        const known = new PartyChest();
        expect(sum(known.items, LIVE_ITEM)).toBe(1);
        const finder = saved(someone('finder'));
        const number = known.letFall(
            known.items.findIndex(item => item?.itemId === LIVE_ITEM),
            1,
            'finder',
        )!;
        finder.inventory.set(0, { itemId: LIVE_ITEM, amount: 1 });
        hasPickedUp(finder, known, number);
        const { chest: after, players } = startsAgain('finder');
        expect([sum(after.items, LIVE_ITEM), has(players[0], LIVE_ITEM)]).toEqual([0, 1]);
    });

    it.each([
        ['empty', ''],
        ['torn', '{ "id": "a", "next": 3, "items": [ { "itemId": 995,'],
        ['something else', '{}'],
        ['nothing', 'null'],
    ])('puts a file aside that is %s, says so, and never takes it for an empty chest', (_, content) => {
        const giver = offers(someone('giver'), { itemId: SWORD, amount: 1 });
        const before = new PartyChest();
        // Stopped between the giver's save and the chest's: only the old file could say
        mockDisk.left = 1;
        giveOffer(giver, before);
        mockDisk.left = Number.POSITIVE_INFINITY;
        mkdirSync(join(mockDisk.folder, 'world'), { recursive: true });
        writeFileSync(FILE(), content);

        const { players } = startsAgain('giver');
        const aside = readdirSync(join(mockDisk.folder, 'world')).filter(name => name.includes('unreadable'));
        expect(aside).toHaveLength(1);
        expect(readFileSync(join(mockDisk.folder, 'world', aside[0]), 'utf8')).toBe(content);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('THE PARTY DROP CHEST CANNOT BE READ'));
        // Neither lost nor doubled: held for them until somebody has read the old one
        expect([sum(players[0].inventory.items, SWORD), has(players[0], SWORD)]).toEqual([0, 1]);
    });

    it('keeps a gift that found no room in the pack through the next gift of the same visit', () => {
        const pack = Array(PACK - 1).fill({ itemId: LOBSTER, amount: 1 });
        const giver = offers(someone('giver', pack), SWORD_ITEM, SWORD_ITEM, SWORD_ITEM);
        const before = new PartyChest();
        // The giver is saved, the chest is not
        mockDisk.left = 1;
        giveOffer(giver, before);
        const { chest, players } = startsAgain('giver');
        const [back] = players;
        expect([sum(back.inventory.items, SWORD), has(back, SWORD)]).toEqual([1, 3]);
        // Seen in the window's row, and given for good now
        expect(sum(itemsHeldBy(back, OFFER), SWORD)).toBe(2);
        expect(giveOffer(back, chest)).toBe(true);
        expect([sum(chest.items, SWORD), has(back, SWORD)]).toEqual([2, 1]);
    });

    it('neither takes nor gives while its file cannot be written', () => {
        const chest = new PartyChest();
        chest.receive([{ itemId: COINS, amount: 500 }], chest.number(), 'another');
        const giver = saved(offers(someone('giver'), SWORD_ITEM));
        mockDisk.shut = true;
        expect(giveOffer(giver, chest)).toBe(false);
        expect(chest.letFall(0, 100, 'finder')).toBeNull();
        expect([has(giver, SWORD), itemsHeldBy(giver, OFFER), sum(chest.items, SWORD), sum(chest.items, COINS)]).toEqual([
            1,
            [SWORD_ITEM],
            0,
            500,
        ]);
        mockDisk.shut = false;
        const { chest: after, players } = startsAgain('giver');
        expect([has(players[0], SWORD), sum(after.items, SWORD), sum(after.items, COINS)]).toEqual([1, 0, 500]);
    });

    it('begins no gift over one that is not settled', () => {
        const chest = new PartyChest();
        const giver = offers(someone('giver'), SWORD_ITEM);
        holdItems(giver, 'party:gift', [{ itemId: COINS, amount: 5 }]);
        expect(giveOffer(giver, chest)).toBe(false);
        expect([has(giver, SWORD), has(giver, COINS), chest.count]).toEqual([1, 5, 0]);
    });

    describe('a gift in doubt, of a chest that was put aside', () => {
        const inDoubt = (writes: number): { old: string; giver: Player; chest: PartyChest } => {
            const giver = offers(someone('giver'), SWORD_ITEM);
            const before = new PartyChest();
            before.receive([{ itemId: LOBSTER, amount: 1 }], before.number(), 'another');
            mockDisk.left = writes;
            giveOffer(giver, before);
            mockDisk.left = Number.POSITIVE_INFINITY;
            const old = readFileSync(FILE(), 'utf8');
            writeFileSync(FILE(), old.slice(0, 40));
            const { chest, players } = startsAgain('giver');
            return { old, giver: players[0], chest };
        };

        it.each([1, 2])('stays held through gifts to the new one, and through logins (%d writes)', writes => {
            const { giver, chest } = inDoubt(writes);
            expect(has(giver, SWORD)).toBe(1);
            for (const amount of [100, 200]) {
                holdItems(giver, OFFER, [{ itemId: COINS, amount }]);
                expect(giveOffer(giver, chest)).toBe(true);
            }
            expect([has(giver, SWORD), sum(giver.inventory.items, SWORD), sum(chest.items, COINS)]).toEqual([1, 0, 300]);
            const [again] = startsAgain('giver').players;
            expect([has(again, SWORD), sum(again.inventory.items, SWORD)]).toEqual([1, 0]);
        });

        // One write: the old chest never had it. Two: it did
        it.each([
            [1, 1, 0],
            [2, 0, 1],
        ])('is settled when the old file is put back (%d writes)', (writes, theirs, chests) => {
            const { old, giver } = inDoubt(writes);
            saved(giver);
            writeFileSync(FILE(), old);
            const { chest, players } = startsAgain('giver');
            expect([sum(players[0].inventory.items, SWORD), has(players[0], SWORD), sum(chest.items, SWORD)]).toEqual([
                theirs,
                theirs,
                chests,
            ]);
        });
    });

    describe('counted at every step', () => {
        const ALL = 1_000;
        /** Two gifts and two finds, one after the other, one write of them all failing, and the server started again after so many steps. */
        const plays = (fails: number, steps: number): void => {
            const giver = saved(someone('giver', [{ itemId: COINS, amount: ALL }]));
            const finder = saved(someone('finder'));
            const chest = new PartyChest();
            /** What lies there, by the number it fell under. */
            const floor = new Map<number, number>();
            const counted = (): number =>
                has(giver, COINS) + has(finder, COINS) + sum(chest.items, COINS) + [...floor.values()].reduce((a, b) => a + b, 0);
            const offersCoins = (amount: number): void => {
                const held = giver.inventory.items[0]!;
                giver.inventory.set(0, { itemId: COINS, amount: held.amount - amount });
                holdItems(giver, OFFER, [{ itemId: COINS, amount }]);
            };
            const falls = (amount: number): void => {
                const slot = chest.items.findIndex(item => item?.itemId === COINS);
                const there = chest.items[slot]?.amount ?? 0;
                const number = slot === -1 ? null : chest.letFall(slot, amount, 'finder');
                if (number !== null) {
                    floor.set(number, Math.min(amount, there));
                }
            };
            const picksUp = (): void => {
                const [lying] = floor;
                if (lying) {
                    floor.delete(lying[0]);
                    finder.inventory.set(0, { itemId: COINS, amount: (finder.inventory.items[0]?.amount ?? 0) + lying[1] });
                    hasPickedUp(finder, chest, lying[0]);
                }
            };
            const moves = [
                () => offersCoins(300),
                () => giveOffer(giver, chest),
                () => falls(120),
                () => picksUp(),
                () => offersCoins(50),
                () => giveOffer(giver, chest),
                () => falls(70),
                () => falls(10),
                () => picksUp(),
            ];
            mockDisk.fails = fails;
            for (const [step, move] of moves.slice(0, steps).entries()) {
                move();
                expect([`step ${step}`, counted()]).toEqual([`step ${step}`, ALL]);
            }
            const after = startsAgain('giver', 'finder');
            const all = sum(after.chest.items, COINS) + after.players.reduce((total, player) => total + has(player, COINS), 0);
            expect([`started after ${steps}`, all]).toEqual([`started after ${steps}`, ALL]);
        };

        it.each(Array.from({ length: 16 }, (_, fails) => fails))(
            'nothing is lost and nothing is there twice when write %d fails',
            fails => {
                for (let steps = 1; steps <= 9; steps++) {
                    rmSync(mockDisk.folder, { recursive: true, force: true });
                    mockDisk.saves = {};
                    plays(fails, steps);
                }
            },
        );
    });
});
