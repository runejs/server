import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { NpcServerConfig } from '@engine/config/npc-config';
import { type ShopConfiguration, completed } from '@engine/config/shop-config';
import * as items from '../../../../data/config/item-registry.json';
import * as data from '../../../../data/config/shopkeepers.json';

const CONFIG = join(__dirname, '../../../../data/config');
const entries = <T>(folder: string): [string, T][] =>
    readdirSync(join(CONFIG, folder), { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.json'))
        .flatMap(file => Object.entries(JSON.parse(readFileSync(join(CONFIG, folder, file), 'utf8')) as Record<string, T>));

/** Every NPC placed in the world, by its key, as often as it is placed. */
const spawned = readdirSync(join(CONFIG, 'npc-spawns'), { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.json'))
    .flatMap(file => (JSON.parse(readFileSync(join(CONFIG, 'npc-spawns', file), 'utf8')) as { npc: string }[]).map(({ npc }) => npc));

const written = Object.fromEntries(entries<ShopConfiguration>('shops'));
const shops = new Map(Object.keys(written).map(key => [key, completed(key, written)]));
/** What each NPC can be asked to do, by its key; a variation has its base's options unless it brings its own. */
const options = new Map<string, unknown>();
/** The NPC a key of our own stands for (`as`), whose options it has. */
const standsFor = new Map<string, string>();
for (const [key, npc] of entries<NpcServerConfig>('npcs')) {
    if (key === 'presets') {
        continue;
    }
    options.set(key, npc.cache?.options);
    standsFor.set(key, npc.as ?? key);
    for (const variation of npc.variations ?? []) {
        options.set(`${key}:${variation.suffix}`, variation.cache?.options ?? npc.cache?.options);
        standsFor.set(`${key}:${variation.suffix}`, variation.as ?? `${key}:${variation.suffix}`);
    }
}

/** The shopkeepers of data/config/shopkeepers.json, and the shops they keep. */
describe('the shopkeepers', () => {
    it.each(Object.entries(data.keepers))('%s offers Trade, and keeps %s', (keeper, shop) => {
        expect(options.get(standsFor.get(keeper) ?? keeper)).toContain('Trade');
        expect(shops.has(shop)).toBe(true);
    });

    it.each(Object.entries(data.byTalk).filter(([key]) => !key.startsWith('___')))('%s only talks, and keeps %s', (keeper, shop) => {
        expect(options.get(keeper)).toContain('Talk-to');
        expect(options.get(keeper)).not.toContain('Trade');
        expect(shops.has(shop)).toBe(true);
    });

    it('each have one key, the name everything else knows them by', () => {
        const keepers = [...Object.keys(data.keepers), ...Object.keys(data.byTalk).filter(key => !key.startsWith('___'))];
        expect([...standsFor].filter(([key, as]) => key !== as && (keepers.includes(key) || keepers.includes(as)))).toEqual([]);
    });

    it.each([
        ["Lumbridge's", 'rs:shop/generalshop1', ['rs:shop_keeper', 'rs:varrock_shop_assistant']],
        ["Varrock's", 'rs:shop/generalshop2', ['rs:shop_keeper:522', 'rs:shop_assistant']],
    ])('%s general store has a keeper and an assistant, each there once', (_, shop, staff) => {
        const keepers = new Set(Object.entries(data.keepers).flatMap(([keeper, kept]) => (kept === shop ? [keeper] : [])));
        expect(spawned.filter(npc => keepers.has(npc)).sort()).toEqual([...staff].sort());
    });

    it.each([...shops].map(([key, shop]) => [key, shop] as const))('%s sells items there are, at a known price step', (_key, shop) => {
        const ids = items.ids as Record<string, number>;
        expect(shop.stock.filter(each => each && ids[each.itemKey] === undefined)).toEqual([]);
        expect(shop.stock.length).toBeLessThanOrEqual(40);
        expect(shop.rate_modifier).toBeGreaterThanOrEqual(0);
        expect(shop.name).toBeTruthy();
    });

    /** The RuneScape wiki of 8 April 2007: each rune's lowest price there and its highest, once the shop is out. */
    it.each([
        ['rs:auburys_rune_shop', 'rs:chaos_rune', 90, 112],
        ['rs:auburys_rune_shop', 'rs:death_rune', 180, 223],
        ['rs:bettys_magic_emporium', 'rs:chaos_rune', 90, 112],
        ['rs:bettys_magic_emporium', 'rs:death_rune', 180, 223],
    ])("%s asks from %s's value up to what it did in 2007", (key, rune, lowest, highest) => {
        const { stock, shop_sell_rate, rate_modifier } = shops.get(key)!;
        const { amount } = stock.find(({ itemKey }) => itemKey === rune)!;
        const priceAt = (left: number): number => Math.floor(lowest * (shop_sell_rate! + rate_modifier! * (amount - left)));
        expect(priceAt(amount)).toBe(lowest);
        expect(Math.abs(priceAt(1) - highest)).toBeLessThanOrEqual(1);
    });
});
