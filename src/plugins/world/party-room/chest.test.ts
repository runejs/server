import { PASS } from '@engine/action/hook/action-hook';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { filesToWrite, filesWere, forgetKeptFiles } from '@engine/world/kept-files';
import { holdItems, itemsHeldBy, keepersOf } from '@plugins/world/held-items';
import { logger } from '@runejs/common';
import { CHEST_WINDOW, deposits, giveOffer, recoverGift, withdraws } from './chest';
import { CHEST_SIZE, type PartyChest, isChestKept, openChest } from './chest-file';

/** What is on the disk: the saves by name, and the world's own files. Both change in one round, or neither does (save-files.test.ts). */
const mockDisk = { saves: {} as Record<string, string>, files: {} as Record<string, string> };

jest.mock('@engine/world/actor/player/save-files', () => ({
    readFileOfWorld: (name: string) => mockDisk.files[name] ?? null,
}));
jest.mock('@engine/world/actor/player/player-data', () => ({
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
const FILE = 'party-room.json';

const someone = (username: string, pack: (Item | null)[] = [], savedMetadata: Record<string, unknown> = {}): Player => {
    const inventory = new ItemContainer(PACK);
    inventory.setAll(Array.from({ length: PACK }, (_, slot) => pack[slot] ?? null));
    return { username, inventory, savedMetadata } as unknown as Player;
};
const offers = (player: Player, ...items: Item[]): Player => {
    holdItems(player, OFFER, items);
    return player;
};
/** A round, as the world makes it: everybody and the chest, or nobody and nothing. */
const round = (players: Player[], works = true): void => {
    const files = filesToWrite();
    if (works) {
        players.forEach(({ username, inventory, savedMetadata }) => {
            mockDisk.saves[username] = JSON.stringify({ inventory: inventory.items, savedMetadata });
        });
        files.forEach((content, name) => {
            mockDisk.files[name] = content;
        });
    }
    filesWere(files, works);
};
/** The server was killed, and starts again: the chest as its file has it, and the players as their saves do. */
const startsAgain = (...usernames: string[]): { chest: PartyChest; players: Player[] } => {
    forgetKeptFiles();
    const chest = openChest();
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
        mockDisk.saves = {};
        mockDisk.files = {};
        forgetKeptFiles();
        jest.mocked(logger.error).mockClear();
    });

    describe('has everything once, whenever the server is killed', () => {
        const ALL = 1_000;
        const STEPS = 10;
        /** Two gifts, three finds, one of them handed on and one that nobody has yet, step by step. */
        const party = (chest: PartyChest, giver: Player, finder: Player, friend: Player) => {
            const lying: { number: number; amount: number }[] = [];
            const gets = (player: Player, amount: number): void =>
                player.inventory.set(0, { itemId: COINS, amount: (player.inventory.items[0]?.amount ?? 0) + amount });
            const falls = (amount: number) => (): void => {
                lying.push({ number: chest.letFall(0, amount, finder.username)!, amount });
            };
            const isFoundBy = (player: Player) => (): void => {
                const { number, amount } = lying.shift()!;
                gets(player, amount);
                chest.noLongerLies(number);
            };
            const offersCoins = (amount: number) => (): void => {
                gets(giver, -amount);
                offers(giver, { itemId: COINS, amount });
            };
            const gives = (): void => void giveOffer(giver, chest);
            const handsOn = (): void => {
                gets(finder, -150);
                gets(friend, 150);
            };
            return {
                steps: [
                    offersCoins(500),
                    gives,
                    falls(200),
                    isFoundBy(finder),
                    offersCoins(100),
                    falls(50),
                    gives,
                    isFoundBy(friend),
                    handsOn,
                    falls(25),
                ],
                onFloor: () => lying.reduce((total, { amount }) => total + amount, 0),
            };
        };

        it.each(Array.from({ length: STEPS + 1 }, (_, killed) => killed))(
            'after step %d, whichever step the last round that worked was after',
            killed => {
                for (let saved = 0; saved <= killed; saved++) {
                    mockDisk.saves = {};
                    mockDisk.files = {};
                    forgetKeptFiles();
                    const chest = openChest();
                    const everybody = [someone('giver', [{ itemId: COINS, amount: ALL }]), someone('finder'), someone('friend')];
                    const [giver, finder, friend] = everybody;
                    const inPlayers = (players: Player[]): number => players.reduce((all, player) => all + has(player, COINS), 0);
                    const { steps, onFloor } = party(chest, giver, finder, friend);
                    expect(steps).toHaveLength(STEPS);
                    round(everybody);
                    steps.slice(0, killed).forEach((step, at) => {
                        step();
                        expect(sum(chest.items, COINS) + onFloor() + inPlayers(everybody)).toBe(ALL);
                        if (at + 1 === saved) {
                            round(everybody);
                        }
                    });
                    round(everybody, false);

                    const first = startsAgain('giver', 'finder', 'friend');
                    expect([saved, sum(first.chest.items, COINS) + inPlayers(first.players)]).toEqual([saved, ALL]);
                    // And a second start and login change nothing
                    round(first.players);
                    const second = startsAgain('giver', 'finder', 'friend');
                    expect([saved, sum(second.chest.items, COINS) + inPlayers(second.players)]).toEqual([saved, ALL]);
                }
            },
        );
    });

    it('takes back what lay on the floor as the server stopped, and forgets what nobody wanted', () => {
        const chest = openChest();
        chest.takesIn([SWORD_ITEM, { itemId: LOBSTER, amount: 1 }]);
        chest.noLongerLies(chest.letFall(1, 1, 'finder')!);
        chest.letFall(0, 1, 'finder');
        expect(chest.count).toBe(0);
        round([]);
        const { chest: after } = startsAgain();
        expect([sum(after.items, SWORD), sum(after.items, LOBSTER)]).toEqual([1, 0]);
    });

    it('gives an offer back to whoever left the world with it, and holds on to what does not fit', () => {
        openChest();
        round([offers(someone('giver', Array(PACK - 1).fill({ itemId: LOBSTER, amount: 1 })), SWORD_ITEM, SWORD_ITEM)]);
        const { players } = startsAgain('giver');
        expect([sum(players[0].inventory.items, SWORD), itemsHeldBy(players[0], OFFER).length]).toEqual([1, 1]);
        // Room made, the next login brings the other
        players[0].inventory.set(0, null);
        round(players);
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
        const chest = openChest();
        chest.takesIn(Array(CHEST_SIZE - 1).fill({ itemId: LOBSTER, amount: 1 }));
        const giver = offers(someone('giver'), SWORD_ITEM, SWORD_ITEM);
        expect(giveOffer(giver, chest)).toBe(true);
        expect([chest.count, itemsHeldBy(giver, OFFER)]).toEqual([CHEST_SIZE, [SWORD_ITEM]]);
        // The 217th
        expect(giveOffer(giver, chest)).toBe(false);
        expect([chest.count, has(giver, SWORD)]).toEqual([CHEST_SIZE, 1]);
    });

    it('keeps an item it does not know until it does', () => {
        giveOffer(offers(someone('giver'), { itemId: LIVE_ITEM, amount: 1 }), openChest());
        round([]);
        mockKnown.delete(LIVE_ITEM);
        for (let start = 0; start < 2; start++) {
            expect(startsAgain().chest.count).toBe(0);
            round([]);
        }
        mockKnown.add(LIVE_ITEM);
        expect(sum(startsAgain().chest.items, LIVE_ITEM)).toBe(1);
    });

    it.each([
        ['empty', ''],
        ['torn', '{ "id": "a", "next": 3, "items": [ { "itemId": 995,'],
        ['something else', '{}'],
        ['nothing', 'null'],
    ])('is shut where its file is %s, which stays as it is', (_, content) => {
        mockDisk.files[FILE] = content;
        const chest = openChest();
        const giver = offers(someone('giver', [], { partyRoomGift: { chest: 'a', number: 2 } }), SWORD_ITEM);
        holdItems(giver, 'party:gift', [{ itemId: COINS, amount: 5 }]);
        expect([isChestKept(), giveOffer(giver, chest), chest.count]).toEqual([false, false, 0]);
        round([giver]);
        expect(mockDisk.files[FILE]).toBe(content);
        expect(logger.error).toHaveBeenCalled();
        // The offer is theirs again; the old gift waits until somebody has put the file right
        const [back] = startsAgain('giver').players;
        expect([sum(back.inventory.items, SWORD), sum(back.inventory.items, COINS), has(back, COINS)]).toEqual([1, 0, 5]);
        expect(back.savedMetadata.partyRoomGift).toBeDefined();
    });

    it('neither takes nor gives after a round that failed, until one works', () => {
        const chest = openChest();
        chest.takesIn([{ itemId: COINS, amount: 500 }]);
        const giver = offers(someone('giver'), SWORD_ITEM);
        round([giver], false);
        expect([isChestKept(), giveOffer(giver, chest), has(giver, SWORD)]).toEqual([false, false, 1]);
        round([giver]);
        expect([isChestKept(), giveOffer(giver, chest), has(giver, SWORD)]).toEqual([true, true, 0]);
    });

    describe('as the server before this way left it', () => {
        const ID = 'the-chest';
        const old = (rest: Record<string, unknown>): void => {
            mockDisk.files[FILE] = JSON.stringify({ id: ID, next: 9, items: [], given: {}, lying: {}, unplaced: [], ...rest });
        };
        /** One of these as a save has it. */
        const savedSword = (): unknown => {
            const chest = openChest();
            chest.takesIn([SWORD_ITEM]);
            const [saved] = JSON.parse(chest.written()).items;
            forgetKeptFiles();
            return saved;
        };

        // Killed after the giver's save and before the chest's; after the chest's; and with a chest that had been begun anew
        it.each([
            ['the chest never had goes back', false, ID, [1, 0]],
            ['the chest has is struck out', true, ID, [0, 1]],
            ['went to a lost chest stays held', false, 'another', [0, 0]],
        ])('a gift that %s', (_, arrived, chestOfMark, [theirs, chests]) => {
            old(arrived ? { items: [savedSword()], given: { 8: 'giver' } } : {});
            const giver = someone('giver', [], { partyRoomGift: { chest: chestOfMark, number: 8 } });
            holdItems(giver, 'party:gift', [SWORD_ITEM]);
            mockDisk.saves.giver = JSON.stringify({ inventory: giver.inventory.items, savedMetadata: giver.savedMetadata });
            for (let start = 0; start < 2; start++) {
                const { chest, players } = startsAgain('giver');
                expect([sum(players[0].inventory.items, SWORD), sum(chest.items, SWORD)]).toEqual([theirs, chests]);
                expect(has(players[0], SWORD) + sum(chest.items, SWORD)).toBe(1);
                round(players);
            }
        });

        it.each([
            ['has it, by the mark in their save', [{ chest: ID, number: 7 }], 0],
            ['has it not', [], 1],
        ])('what fell for one who %s', (_, taken, chests) => {
            old({ lying: { 7: { item: savedSword(), player: 'finder' } } });
            mockDisk.saves.finder = JSON.stringify({ inventory: [], savedMetadata: { partyRoomTaken: taken } });
            for (let start = 0; start < 2; start++) {
                const { chest, players } = startsAgain('finder');
                expect(sum(chest.items, SWORD)).toBe(chests);
                expect(players[0].savedMetadata.partyRoomTaken).toBeUndefined();
                round(players);
            }
        });

        it('is written in the form that server can read', () => {
            const chest = openChest();
            chest.takesIn([SWORD_ITEM, { itemId: COINS, amount: 5 }]);
            const number = chest.letFall(0, 1, 'finder')!;
            round([]);
            const file = JSON.parse(mockDisk.files[FILE]);
            expect(Object.keys(file).sort()).toEqual(['given', 'id', 'items', 'lying', 'next', 'unplaced']);
            expect([file.given, file.lying[number].player, file.next]).toEqual([{}, 'finder', number + 1]);
        });
    });
});
