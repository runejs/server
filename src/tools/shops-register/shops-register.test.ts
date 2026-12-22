import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { NpcDetails } from '@engine/config/npc-config';
import { Shop } from '@engine/config/shop-config';
import { actionHookMap } from '@engine/plugins/loader';
import { type ShopFile, faultsIn, listOf, newFaults, written } from './faults';
import { openedInTalk } from './shops';
import { Stocks377, differences } from './stocks-377';
import { isTrade, shopsOpenedBy } from './trade';

// The pipe asks the configs whether the NPC is a variation of another; the keeper here is in none
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual<object>('@engine/config/config-handler'),
    findNpc: () => null,
}));

const shop = (stock: ShopFile['stock'], given: Partial<ShopFile> = {}): ShopFile => ({
    ___source: 'the wiki',
    name: 'Shop.',
    rate_modifier: 0.01,
    stock,
    ...given,
});

describe('an option to trade', () => {
    const keeper = { key: 'rs:keeper', name: 'Keeper', gameId: 1 } as NpcDetails;
    const opens = (handler: (action: { player: unknown }) => unknown) => {
        actionHookMap.npc_interaction = [{ type: 'npc_interaction', npcs: 'rs:keeper', options: 'trade', walkTo: true, handler } as never];
        return shopsOpenedBy(keeper, keeper, 'trade');
    };
    const sells = new Shop('rs:shop/test', 'Shop.', false, [], 1, 0.6, 0.01);

    afterEach(() => {
        actionHookMap.npc_interaction = [];
    });

    it('is one by any of its names, and not a purchase', () => {
        expect(['Trade', 'Buy', 'Shop', 'Trade-with', 'Trade-Co-op'].every(isTrade)).toBe(true);
        expect(['Talk-to', 'Buy-pass', 'Buy-plank', 'Exchange'].some(isTrade)).toBe(false);
    });

    it('opens what its hook opens, and no player sees it', async () => {
        expect((await opens(({ player }) => sells.open(player as never))).shops).toEqual(['rs:shop/test']);
        expect((await opens(async ({ player }) => sells.open(player as never))).shops).toEqual(['rs:shop/test']);
        expect(Shop.prototype.open).toBe(sells.open);
    });

    it('is asked for a player who has done the quests given', async () => {
        const afterTrials = ({ player }: { player: unknown }) => {
            if ((player as { quests: { questId: string }[] }).quests.some(({ questId }) => questId === 'rs:trials')) {
                sells.open(player as never);
            }
        };
        expect((await opens(afterTrials)).shops).toEqual([]);
        expect((await shopsOpenedBy(keeper, keeper, 'trade', ['rs:trials'])).shops).toEqual(['rs:shop/test']);
    });

    it('opens nothing when it only talks, never ends, fails or is nobody’s', async () => {
        expect((await opens(() => undefined)).shops).toEqual([]);
        expect((await opens(() => new Promise(() => undefined))).shops).toEqual([]);
        const failed = await opens(() => {
            throw new Error('no world');
        });
        expect(failed).toEqual({ shops: [], failure: 'no world' });
        actionHookMap.npc_interaction = [];
        expect(await shopsOpenedBy(keeper, keeper, 'trade')).toEqual({ shops: [] });
    });
});

describe('a shop opened in talk', () => {
    it('is opened by a keeper who is about, and by no other', () => {
        const byTalk = { ___source: 'the cache', 'rs:barman': 'rs:shop/bar', 'rs:afflicted': 'rs:shop/store' };
        expect(openedInTalk(byTalk, new Set(['rs:barman', 'rs:guard']))).toEqual(['rs:shop/bar']);
    });
});

describe('a shop', () => {
    const pot = { itemKey: 'rs:pot', amount: 5, restock: 10 };

    it('is right with a source, and items there are that come back', () => {
        expect(faultsIn(shop([pot, { itemKey: 'rs:jug', amount: 0 }]), () => true)).toEqual([]);
    });

    it('is wrong without', () => {
        const wrong = shop([pot, pot, { itemKey: 'rs:hat', amount: 1 }], { ___source: undefined });
        expect(faultsIn(wrong, key => key !== 'rs:hat')).toEqual([
            'no source',
            'no such item: rs:hat',
            'listed twice: rs:pot',
            'never restocks: rs:hat',
        ]);
    });
});

describe('the known faults', () => {
    const known = { 'no source': ['a', 'b'] };
    const still = [
        { key: 'a', fault: 'no source' },
        { key: 'c', fault: 'nobody opens it' },
    ];

    it('tell what is new, and are trimmed and added to', () => {
        expect(newFaults(still, known)).toEqual([still[1]]);
        expect(listOf(known, still)).toEqual({ 'no source': ['a'] });
        expect(listOf(known, null, [still[1]])).toEqual({ 'no source': ['a', 'b'], 'nobody opens it': ['c'] });
        expect(JSON.parse(written(known))).toEqual(known);
    });
});

describe("Lost City's shops", () => {
    let source: string;

    beforeAll(() => {
        source = mkdtempSync(join(tmpdir(), 'shops-'));
        const write = (path: string, text: string): void => {
            mkdirSync(join(source, path, '..'), { recursive: true });
            writeFileSync(join(source, path), text);
        };
        write('pack/obj.pack', '1=pot_empty\n2=jug_empty\n');
        write('pack/npc.pack', '7=keeper\n');
        write(
            'scripts/_unpack/727/all.inv',
            '[store]\n// https://example.org/store.png (2005)\nallstock=yes\nstock1=pot_empty,5,10\nstock2=jug_empty,2,100\n\n[spare]\nstock1=jug_empty,1,10\n\n[bank]\nsize=1\n',
        );
        write(
            'scripts/_unpack/377/all.npc',
            '[keeper]\nname=Keeper\nparam=owned_shop,store\nparam=shop_sell_multiplier,1300\nparam=shop_buy_multiplier,400\nparam=shop_delta,30\nparam=shop_title,Store.\n',
        );
        write('scripts/stall.rs2', '~openshop(stall, 550, 1000, 20, "The Stall!");\n');
    });

    afterAll(() => rmSync(source, { recursive: true }));

    it('are read with their terms, by keeper and by script', () => {
        const read = new Stocks377(source);
        expect(read.ofKeeper(7)).toEqual({ inv: 'store', sell: 1300, buy: 400, delta: 30, title: 'Store.' });
        expect(read.ofShop('stall')).toMatchObject({ sell: 1000, buy: 550, delta: 20 });
        expect(read.stocks.get('store')!.links).toEqual(['https://example.org/store.png']);
        expect([read.invOf('rs:shop/store', []), read.invOf('rs:our_store', [7]), read.invOf('rs:ours', [])]).toEqual([
            'store',
            'store',
            undefined,
        ]);
        expect(read.unkept).toEqual(['spare']);
    });

    it('are compared with ours, item by item', () => {
        const read = new Stocks377(source);
        const ids: Record<string, number> = { 'rs:pot': 1, 'rs:knife': 3 };
        const ours = shop(
            [
                { itemKey: 'rs:pot', amount: 3, restock: 10 },
                { itemKey: 'rs:knife', amount: 1, restock: 10 },
            ],
            { name: 'Store.', general_store: true, shop_sell_rate: 1.3, shop_buy_rate: 0.4, rate_modifier: 0.03 },
        );
        expect(differences(ours, read.stocks.get('store')!, read.ofKeeper(7), key => ids[key])).toEqual([
            'pot ×3, there ×5',
            'knife not there',
            'jug_empty ×2 missing',
        ]);
    });
});
