import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import { POISONED } from './weapon-poison.plugin';

/** Poisoned things of the 435 that nothing clean stands behind: by id, as poisoned-weapons.json has them too. */
const NOTHING_CLEAN = new Map([
    [818, 'Poisoned dart(p)'],
    [1235, 'Poisoned dagger(p)'],
]);
const LAST_ITEM = 9925;

describe('weapon poison', () => {
    it('has a way to every weapon the cache has with a (p) behind its name', () => {
        const { itemStore } = new Filestore('cache', { xteas: {} }).configStore;
        const named = Array.from({ length: LAST_ITEM + 1 }, (_, id) => id).flatMap(id => {
            const { name, widgetOptions } = itemStore.getItem(id) ?? {};
            return name?.endsWith('(p)') && widgetOptions?.includes('Wield') ? [[id, name] as const] : [];
        });
        // The count, so that a cache that does not read fails here and not in silence
        expect(named.length).toBeGreaterThan(50);
        const reached = new Set([...POISONED.values()].map(({ plain }) => gameId(plain)));
        expect(named.filter(([id]) => !reached.has(id))).toEqual([...NOTHING_CLEAN]);
        expect([...reached].filter(id => !named.some(([each]) => each === id))).toEqual([]);
    });
});
