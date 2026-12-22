import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { NpcServerConfig } from '@engine/config/npc-config';
import type { ShopConfiguration } from '@engine/config/shop-config';
import * as items from '../../../../data/config/item-registry.json';
import * as data from '../../../../data/config/shopkeepers.json';

const CONFIG = join(__dirname, '../../../../data/config');
const entries = <T>(folder: string): [string, T][] =>
    readdirSync(join(CONFIG, folder), { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.json'))
        .flatMap(file => Object.entries(JSON.parse(readFileSync(join(CONFIG, folder, file), 'utf8')) as Record<string, T>));

const shops = new Map(entries<ShopConfiguration>('shops'));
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

    it.each([...shops].map(([key, shop]) => [key, shop] as const))('%s sells items there are, at a known price step', (_key, shop) => {
        const ids = items.ids as Record<string, number>;
        expect(shop.stock.filter(each => each && ids[each.itemKey] === undefined)).toEqual([]);
        expect(shop.stock.length).toBeLessThanOrEqual(40);
        expect(shop.rate_modifier).toBeGreaterThanOrEqual(0);
        expect(shop.name).toBeTruthy();
    });
});
