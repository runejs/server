import { join } from 'path';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import { ItemRegistry } from './item-registry';

/**
 * Whether an item can be sold and traded must be said, as one that says nothing can be. The 435 cache has a bank note of
 * whatever Jagex let players trade and does not stack, so an item with a note need say nothing; any other must.
 * `npm run items:tradable` compares them all with the sources.
 */
describe('whether an item can be traded', () => {
    /** In no source, and none that a player gets: what a stack of broad arrows is drawn as, and an unused tiara. */
    const UNKNOWN = [
        'rs:broad_arrows:stack_2',
        'rs:broad_arrows:stack_3',
        'rs:broad_arrows:stack_4',
        'rs:broad_arrows:stack_5',
        'rs:broken_tiara',
    ];
    let items: Record<string, ItemDetails>;
    let named: ItemDetails[];

    beforeAll(async () => {
        const registry = ItemRegistry.load(join('data', 'config', 'item-registry.json'), { readonly: true });
        ({ items } = await loadItemConfigurations(join('data', 'config', 'items'), registry));
        named = Object.values(items).filter(({ key, name }) => name && !key.endsWith(':noted'));
    });

    const tradable = (key: string): boolean | undefined => items[key].tradable;

    it('is said of every item the cache has no bank note of', () => {
        expect(named.length).toBeGreaterThan(6_000);
        const silent = named.filter(({ key }) => !(`${key}:noted` in items) && typeof tradable(key) !== 'boolean').map(({ key }) => key);
        expect(silent.sort()).toEqual([...UNKNOWN].sort());
    });

    it('is no for quest items, and yes for what the game trades unnoted', () => {
        const quest = ['rs:portrait', 'rs:key_print', 'rs:pirate_message', 'rs:research_package', 'rs:khazard_cell_keys', 'rs:dossier'];
        expect(quest.filter(key => tradable(key) !== false)).toEqual([]);
        const traded = ['rs:coins', 'rs:cannonball', 'rs:feather', 'rs:guam_seed', 'rs:fire_rune', 'rs:logs', 'rs:cake:0'];
        expect(traded.filter(key => tradable(key) === false)).toEqual([]);
    });
});

describe('a staff', () => {
    it('saves the runes of its elements, plain, battlestaff and mystic', async () => {
        const registry = ItemRegistry.load(join('data', 'config', 'item-registry.json'), { readonly: true });
        const { items } = await loadItemConfigurations(join('data', 'config', 'items'), registry);
        const elements: Record<string, string[]> = { lava: ['fire', 'earth'], mud: ['water', 'earth'] };
        for (const element of ['air', 'water', 'earth', 'fire']) {
            elements[element] = [element];
        }
        const staves = Object.values(items).filter(({ key, name }) => !key.endsWith(':noted') && /staff/i.test(name));
        const saves = staves.flatMap(({ name, metadata }) => {
            const element = name.toLowerCase().match(/\b(air|water|earth|fire|lava|mud)\b/)?.[1];
            return element ? [[name, [metadata?.rune_substitute].flat(), elements[element]] as const] : [];
        });
        expect(saves).toHaveLength(16);
        for (const [name, saved, wanted] of saves) {
            expect([name, saved]).toEqual([name, wanted]);
        }
    });
});
