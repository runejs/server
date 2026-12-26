import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { settleExchange } from '@plugins/world/two-saves';
import type { OwnedHouse } from './owned-house';
import { type Purse, moveCoins } from './purses';

const COINS = 995;
/** The disk of a server that stops after so many writes; the saves of everybody are one of them. */
const mockDisk = { left: Number.POSITIVE_INFINITY, saves: {} as Record<string, string> };
const mockWorld = new Map<string, Player>();
const mockWrite = (...players: Player[]): boolean => {
    if (mockDisk.left <= 0) {
        return false;
    }
    mockDisk.left--;
    for (const { username, inventory, savedMetadata } of players) {
        mockDisk.saves[username] = JSON.stringify({ inventory: inventory.items, savedMetadata });
    }
    return true;
};
const mockSaveEverybody = (): Set<Player> => new Set(mockWrite(...mockWorld.values()) ? mockWorld.values() : []);

jest.mock('@engine/world', () => ({ activeWorld: { saveEverybody: () => mockSaveEverybody() } }));
jest.mock('@engine/world/actor/player/player-data', () => ({
    saveAlone: (player: Player) => mockWrite(player),
    playerExists: (username: string) => mockDisk.saves[username] !== undefined,
    loadPlayerSave: (username: string) => (mockDisk.saves[username] ? JSON.parse(mockDisk.saves[username]) : null),
}));
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (gameId: number) => ({ key: `rs:${gameId}`, gameId, stackable: gameId === 995 }),
    itemIdentity: { idOf: (key: string) => Number(key.slice(3)), keyOf: (id: number) => `rs:${id}` },
}));
jest.mock('@runejs/common', () => ({
    ...jest.requireActual('@runejs/common'),
    logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));

const house = (): OwnedHouse => ({ town: 'rimmington', style: 'basic_wood', rooms: [], treasure: 300 });

const comes = (username: string, pack: (Item | null)[], savedMetadata: Record<string, unknown>): Player => {
    const inventory = new ItemContainer(28);
    inventory.setAll(Array.from({ length: 28 }, (_, slot) => pack[slot] ?? null));
    const player = {
        username,
        inventory,
        savedMetadata,
        giveItem: (item: Item) => inventory.add(item) !== null,
        save: () => mockSaveEverybody().has(player),
    } as unknown as Player;
    mockWorld.set(username, player);
    return player;
};
const has = ({ inventory, savedMetadata }: Player): number =>
    inventory.amount(COINS) + (savedMetadata.house?.prize ?? 0) + (savedMetadata.house?.treasure ?? 0);

describe('the coins of a house, counted', () => {
    const ALL = 2_000;
    let owner: Player;
    let guest: Player;
    const begins = (): void => {
        mockWorld.clear();
        Object.assign(mockDisk, { left: Number.POSITIVE_INFINITY, saves: {} });
        owner = comes('owner', [{ itemId: COINS, amount: 700 }], { house: house() });
        guest = comes('guest', [{ itemId: COINS, amount: 1_000 }], {});
        owner.save();
    };
    const inChest = (chest: 'prize' | 'treasure'): number => owner.savedMetadata.house[chest] ?? 0;
    const moves: [what: string, move: () => boolean, left: [owner: number, guest: number]][] = [
        ['the owner fills the chest', () => moveCoins(owner, 'pack', owner, 'prize', 100), [1_000, 1_000]],
        ['a guest adds to it', () => moveCoins(guest, 'pack', owner, 'prize', 250), [1_250, 750]],
        ['the guest wins it', () => moveCoins(owner, 'prize', guest, 'pack', inChest('prize')), [900, 1_100]],
        ['the guest reaches the treasure', () => moveCoins(owner, 'treasure', guest, 'pack', inChest('treasure')), [600, 1_400]],
        ['the guest adds all they have', () => moveCoins(guest, 'pack', owner, 'prize', guest.inventory.amount(COINS)), [2_000, 0]],
    ];

    beforeEach(begins);

    it('go over whole, from purse to purse', () => {
        for (const [what, move, left] of moves) {
            expect([what, move(), has(owner), has(guest)]).toEqual([what, true, ...left]);
        }
        expect(owner.savedMetadata.house).toEqual({ ...house(), treasure: undefined, prize: 1_400 });
    });

    it.each(Array.from({ length: 4 * 4 + 1 }, (_, writes) => writes))(
        'are all there, and none twice, when the server stops after %d writes',
        writes => {
            for (const order of [
                ['owner', 'guest'],
                ['guest', 'owner'],
            ]) {
                begins();
                mockDisk.left = writes;
                for (const [what, move] of moves) {
                    move();
                    expect([what, has(owner) + has(guest)]).toEqual([what, ALL]);
                }
                mockWorld.clear();
                mockDisk.left = Number.POSITIVE_INFINITY;
                const back = order.map(username => {
                    const { inventory, savedMetadata } = JSON.parse(mockDisk.saves[username]);
                    const player = comes(username, inventory, savedMetadata);
                    settleExchange(player);
                    return player;
                });
                expect(back.reduce((sum, player) => sum + has(player), 0)).toBe(ALL);
            }
        },
    );

    it('are not taken where they are not, or do not fit', () => {
        guest.inventory.setAll(Array.from({ length: 28 }, () => ({ itemId: 1277, amount: 1 })));
        expect(moveCoins(owner, 'treasure', guest, 'pack', 300)).toBe(false);
        expect(moveCoins(owner, 'prize' satisfies Purse, guest, 'pack', 1)).toBe(false);
        expect(moveCoins(guest, 'pack', owner, 'prize', 0)).toBe(false);
        expect([has(owner), has(guest)]).toEqual([1_000, 0]);
    });
});
