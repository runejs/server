import { ItemRegistry, STATIC_ITEM_ID_LIMIT, shuffleIds } from './item-registry';

describe('the item registry', () => {
    const data = (next_id: number, ids: Record<string, number> = {}) => ({ next_id, versions: { items: 131 }, hash: {}, ids });

    it('gives a new key the next free id and never reuses one', () => {
        const registry = new ItemRegistry(data(10, { 'rs:a': 3 }));
        expect(registry.assign('rs:a')).toBe(3);
        expect(registry.assign('rs:b')).toBe(10);
        expect(registry.assign('rs:c')).toBe(11);
        expect(registry.dirty).toBe(true);
    });

    it('refuses a static id at or above the limit, where items added on a running server live', () => {
        const registry = new ItemRegistry(data(STATIC_ITEM_ID_LIMIT - 1));
        expect(registry.assign('rs:last')).toBe(STATIC_ITEM_ID_LIMIT - 1);
        expect(() => registry.assign('rs:one_too_many')).toThrow(/static item ids end/);
        expect(() => registry.seed('rs:seeded', STATIC_ITEM_ID_LIMIT)).toThrow(/static item ids end/);
    });

    it('refuses to assign when read-only, as on the deployed server', () => {
        const registry = new ItemRegistry(data(10), { readonly: true });
        expect(() => registry.assign('rs:new')).toThrow(/read-only/);
        expect(() => registry.save('/dev/null')).toThrow(/read-only/);
    });

    it('refuses a file that gives one id to two keys', () => {
        expect(() => new ItemRegistry(data(10, { 'rs:a': 3, 'rs:b': 3 }))).toThrow(/both/);
    });

    it('shuffles ids as a repeatable permutation that keeps id 0 and is never saved', () => {
        const ids = Object.fromEntries(Array.from({ length: 50 }, (_, id) => [`rs:item_${id}`, id]));
        const shuffled = shuffleIds(data(50, ids), 7);
        expect(new Set(Object.values(shuffled.ids)).size).toBe(50);
        expect(shuffled.ids['rs:item_0']).toBe(0);
        expect(Object.entries(shuffled.ids).filter(([key, id]) => ids[key] !== id).length).toBeGreaterThan(40);
        expect(shuffleIds(data(50, ids), 7)).toEqual(shuffled);
        expect(shuffleIds(data(50, ids), 8)).not.toEqual(shuffled);

        const registry = new ItemRegistry(data(50, ids), { shuffleSeed: 7 });
        expect(registry.idOf('rs:item_10')).toBe(shuffled.ids['rs:item_10']);
        expect(registry.shuffled).toBe(true);
        expect(() => registry.save('/dev/null')).toThrow(/read-only/);
    });
});
