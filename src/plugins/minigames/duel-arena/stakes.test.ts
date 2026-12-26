import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { offerMore } from '@plugins/player/trade/trade-offer';
import { holdItems, itemsHeldBy } from '@plugins/world/held-items';
import { claimSpoils, keepArrow, lacksRoom, layDown, recover, settle, takeBackOwn } from './stakes';

/**
 * The disk of a server that can stop between any two writes: a player's save and a file of the world's each count as one, and after
 * the last that gets through nothing is written any more, whatever the code goes on to do.
 */
const mockDisk = { folder: '', left: Number.POSITIVE_INFINITY, saves: {} as Record<string, string> };

const mockWrites = (): boolean => {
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
            if (!mockWrites()) {
                throw new Error('the server has stopped');
            }
            fs.renameSync(from, to);
        },
    };
});

/** Who is in the world; their saves are one write (save-files.ts). */
const mockWorld = new Map<string, Player>();
const mockSaveEverybody = (): Set<Player> => {
    if (!mockWrites()) {
        return new Set();
    }
    for (const { username, inventory, savedMetadata } of mockWorld.values()) {
        mockDisk.saves[username] = JSON.stringify({ inventory: inventory.items, savedMetadata });
    }
    return new Set(mockWorld.values());
};
jest.mock('@engine/world', () => ({ activeWorld: { saveEverybody: () => mockSaveEverybody() } }));
jest.mock('@engine/world/actor/player/player-data', () => ({ saveDirectory: () => mockDisk.folder }));

const COINS = 995;
const SWORD = 1277;
const LOBSTER = 379;
const ARROW = 882;
const STACKABLE = [COINS, ARROW];

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    widgets: { inventory: { widgetId: 149, containerId: 0 }, trade: {} },
    findItem: (gameId: number) => ({ key: `rs:${gameId}`, gameId, stackable: STACKABLE.includes(gameId) }),
    itemIdentity: { idOf: (key: string) => Number(key.slice(3)), keyOf: (id: number) => `rs:${id}` },
}));

jest.mock('@runejs/common', () => ({
    ...jest.requireActual('@runejs/common'),
    logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));

interface Someone {
    player: Player;
    floor: Item[];
}

const someone = (username: string, items: (Item | null)[], savedMetadata = {}): Someone => {
    const floor: Item[] = [];
    const inventory = new ItemContainer(28);
    inventory.setAll([...items, ...Array(28 - items.length).fill(null)], false);
    const player: Player = {
        username,
        displayName: username,
        inventory,
        equipment: new ItemContainer(14),
        savedMetadata,
        position: {},
        instance: { spawnWorldItem: (item: Item) => floor.push(item) },
        outgoingPackets: { sendUpdateAllWidgetItems: jest.fn() },
        save: () => mockSaveEverybody().has(player),
    } as unknown as Player;
    mockWorld.set(username, player);
    return { player, floor };
};

const item = (itemId: number, amount = 1): Item => ({ itemId, amount });
const stacks = (id: number): boolean => STACKABLE.includes(id);

const count = (items: (Item | null)[]): Record<number, number> => {
    const counted: Record<number, number> = {};
    for (const one of items) {
        if (one) {
            counted[one.itemId] = (counted[one.itemId] ?? 0) + one.amount;
        }
    }
    return counted;
};

const hasInAll = ({ player, floor }: Someone): Record<number, number> => count([...player.inventory.items, ...floor]);

const loggedIn = (username: string): Someone => {
    const { inventory, savedMetadata } = JSON.parse(mockDisk.saves[username]);
    return someone(username, inventory, savedMetadata);
};

const WINNER = [item(COINS, 1000), item(SWORD), item(SWORD)];
const LOSER = [item(COINS, 500), item(LOBSTER), item(LOBSTER)];

/** Two players with their stakes laid down: 400 coins and a sword against 300 coins and a lobster. */
const duel = (): [Someone, Someone] => {
    const winner = someone('winner', WINNER);
    const loser = someone('loser', LOSER);
    for (const [{ player }, amount] of [
        [winner, 400],
        [loser, 300],
    ] as const) {
        mockDisk.saves[player.username] = JSON.stringify({ inventory: player.inventory.items, savedMetadata: {} });
        const coins = offerMore(player.inventory.items, [], 0, amount, stacks);
        layDown(player, 'a-duel', offerMore(player.inventory.items, coins, 1, 1, stacks));
    }
    return [winner, loser];
};

const WON = [
    { [COINS]: 1300, [SWORD]: 2, [LOBSTER]: 1 },
    { [COINS]: 200, [LOBSTER]: 1 },
];
const UNDECIDED = [count(WINNER), count(LOSER)];

const ledger = (): string => join(mockDisk.folder, 'world', 'duels.json');

beforeEach(() => {
    mockDisk.folder = mkdtempSync(join(tmpdir(), 'duel-'));
    mockDisk.left = Number.POSITIVE_INFINITY;
    mockDisk.saves = {};
    mockWorld.clear();
});

afterEach(() => rmSync(mockDisk.folder, { recursive: true, force: true }));

describe('the stakes of a duel', () => {
    it('leave both inventories as it begins, and come back to each when nobody wins', () => {
        const [winner, loser] = duel();
        expect(hasInAll(winner)).toEqual({ [COINS]: 600, [SWORD]: 1 });
        expect(hasInAll(loser)).toEqual({ [COINS]: 200, [LOBSTER]: 1 });
        takeBackOwn(winner.player);
        takeBackOwn(loser.player);
        expect([winner, loser].map(hasInAll)).toEqual(UNDECIDED);
    });

    it("go to the winner: their own at once, the loser's as they claim it, and only once", () => {
        const [winner, loser] = duel();
        settle('a-duel', winner.player, loser.player);
        expect(hasInAll(winner)).toEqual(UNDECIDED[0]);
        claimSpoils(winner.player);
        claimSpoils(winner.player);
        expect([winner, loser].map(hasInAll)).toEqual(WON);
        expect(JSON.parse(readFileSync(ledger(), 'utf8'))).toEqual({});
    });

    it('are given at the next login when the winner left without claiming them', () => {
        const [winner, loser] = duel();
        settle('a-duel', winner.player, loser.player);
        const back = loggedIn('winner');
        expect(recover(back.player)).toBe(true);
        expect(hasInAll(back)).toEqual(WON[0]);
        // The claim is in the save as well: another login gives nothing more
        const again = loggedIn('winner');
        expect(recover(again.player)).toBe(false);
        expect(hasInAll(again)).toEqual(WON[0]);
    });
});

/**
 * The writes of a whole duel, in order: everybody's saves as it begins; the outcome, the saves and the outcome struck out for each as it
 * ends; the winner's claim. The server stops after each of them, and all log in again, in either order.
 */
describe('a server that stops in the middle of a duel', () => {
    const WRITES = 6;
    const DECIDED_AFTER = 2;

    const play = (): void => {
        const [winner, loser] = duel();
        winner.player.save();
        settle('a-duel', winner.player, loser.player);
        claimSpoils(winner.player);
        winner.player.save();
    };
    const startsAgain = (): void => {
        mockDisk.left = Number.POSITIVE_INFINITY;
        mockWorld.clear();
    };

    it('makes that many writes', () => {
        mockDisk.left = 100;
        play();
        expect(100 - mockDisk.left).toBe(WRITES);
    });

    const stops = Array.from({ length: WRITES + 1 }, (_, writes) => writes);
    it.each(stops.flatMap(writes => [['winner', 'loser'] as const, ['loser', 'winner'] as const].map(order => [writes, order] as const)))(
        'after write %i leaves every item with one of them (logging in: %s)',
        (writes, order) => {
            mockDisk.left = writes;
            play();
            startsAgain();

            const back = Object.fromEntries(order.map(name => [name, loggedIn(name)]));
            order.forEach(name => recover(back[name].player));
            expect([hasInAll(back.winner), hasInAll(back.loser)]).toEqual(writes < DECIDED_AFTER ? UNDECIDED : WON);

            // And a second login changes nothing
            const again = order.map(name => loggedIn(name));
            again.forEach(({ player }) => recover(player));
            expect(again.map(hasInAll)).toEqual(order.map(name => hasInAll(back[name])));
        },
    );

    it.each(stops)("after write %i has what the winner had just got of a third player once, and it is not the third's any more", writes => {
        const FOUND = 50;
        mockDisk.left = writes;
        const passer = someone('passer', [item(COINS, FOUND)]);
        mockDisk.saves.passer = JSON.stringify({ inventory: passer.player.inventory.items, savedMetadata: {} });
        const [winner, loser] = duel();
        // Dropped by the one and picked up by the other, since the last save
        passer.player.inventory.set(0, null);
        winner.player.inventory.add(item(COINS, FOUND));
        winner.player.save();
        settle('a-duel', winner.player, loser.player);
        claimSpoils(winner.player);
        winner.player.save();
        startsAgain();
        const all = ['winner', 'passer', 'loser'].map(name => {
            const back = loggedIn(name);
            recover(back.player);
            return hasInAll(back)[COINS] ?? 0;
        });
        expect(all.reduce((sum, coins) => sum + coins, 0)).toBe(1000 + 500 + FOUND);
    });

    it('gives nothing back while what was decided cannot be read, and loses nothing by it', () => {
        mockDisk.left = DECIDED_AFTER;
        play();
        startsAgain();
        const written = readFileSync(ledger(), 'utf8');
        const { writeFileSync } = jest.requireActual('fs');
        writeFileSync(ledger(), written.slice(0, 20));
        const loser = loggedIn('loser');
        expect(() => recover(loser.player)).toThrow();
        expect(itemsHeldBy(loser.player, 'duel:stake')).toHaveLength(2);

        writeFileSync(ledger(), written);
        recover(loser.player);
        expect(hasInAll(loser)).toEqual(WON[1]);
    });

    it('writes nothing of the world where there has been no duel', () => {
        expect(recover(someone('nobody', []).player)).toBe(false);
        expect(existsSync(ledger())).toBe(false);
    });
});

describe('room for a duel', () => {
    const full = (free: number): Item[] => Array.from({ length: 28 - free }, () => item(LOBSTER));

    it('is asked for the stake one may win', () => {
        const { player } = someone('full', full(1));
        expect(lacksRoom(player, 0, [], [item(SWORD)])).toBeNull();
        expect(lacksRoom(player, 0, [], [item(SWORD), item(SWORD)])).toBe('stake');
    });

    it('counts a stack that is there already, up to the most it holds', () => {
        const { player } = someone('rich', [...full(1), item(COINS, 2_000_000_000)]);
        expect(lacksRoom(player, 0, [], [item(COINS, 100)])).toBeNull();
        expect(lacksRoom(player, 0, [], [item(COINS, 200_000_000)])).toBe('stake');
    });
});

it('keeps the arrows shot, and what does not fit falls at the feet', () => {
    const archer = someone(
        'archer',
        Array.from({ length: 28 }, () => item(LOBSTER)),
    );
    keepArrow(archer.player, item(ARROW));
    keepArrow(archer.player, item(ARROW));
    holdItems(archer.player, 'someone:else', [item(SWORD)]);
    takeBackOwn(archer.player);
    expect(archer.floor).toEqual([item(ARROW, 2)]);
    expect(itemsHeldBy(archer.player, 'someone:else')).toEqual([item(SWORD)]);
});
