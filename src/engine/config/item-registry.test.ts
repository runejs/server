import { ItemRegistry, STATIC_ITEM_ID_LIMIT } from './item-registry';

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
});
