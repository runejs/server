import { ITEM_ID_END, ItemRegistry, NATIVE_ITEM_COUNT, shuffleIds } from './item-registry';

describe('the item registry', () => {
    const data = (next_id: number, ids: Record<string, number> = {}) => ({ next_id, versions: { items: 131 }, hash: {}, ids });

    it("gives a new key the lowest id past the game's own that no key holds, and never reuses one", () => {
        const registry = new ItemRegistry(data(10, { 'rs:a': 3, 'rs:held': NATIVE_ITEM_COUNT + 1 }));
        expect(registry.assign('rs:a')).toBe(3);
        expect(registry.assign('rs:b')).toBe(NATIVE_ITEM_COUNT);
        expect(registry.assign('rs:c')).toBe(NATIVE_ITEM_COUNT + 2);
        expect(registry.dirty).toBe(true);
    });

    it('skips the numbers held outside its file, as items a running server added', () => {
        const registry = new ItemRegistry(data(10));
        registry.holdElsewhere(id => id === NATIVE_ITEM_COUNT);
        expect(registry.assign('rs:b')).toBe(NATIVE_ITEM_COUNT + 1);
    });

    it('refuses an id past what the wire carries', () => {
        const registry = new ItemRegistry(data(10));
        expect(() => registry.seed('rs:seeded', ITEM_ID_END)).toThrow(/16 bits/);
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

    it('reads a file from before builds as a one-build map, and writes the map, every build kept', () => {
        const registry = new ItemRegistry({ next_id: 10, versions: { items: 131 }, hash: { items: 'host' }, ids: {} });
        expect(registry.versionOf('items', 'host')).toBe(131);
        expect(registry.latestVersion('items')).toBe(131);
        registry.setBuild('items', 132, 'developer');
        expect(registry.toJSON()).toEqual({ next_id: 10, builds: { items: { host: 131, developer: 132 } }, ids: {} });
        // A registry seeded from the cache has a version and no build: a first build goes past it
        expect(new ItemRegistry({ next_id: 0, versions: { items: 40 }, ids: {} }).latestVersion('items')).toBe(40);
    });
});
