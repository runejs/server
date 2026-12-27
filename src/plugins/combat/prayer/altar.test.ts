import { readFileSync } from 'fs';
import { logger } from '@runejs/common';
import { Filestore, type ObjectConfig } from '@runejs/filestore';
import { ALTARS, MONASTERY, NATURE, SHRINE, TRAPPED } from './altar.plugin';

/**
 * Every object on the 435's map that can be prayed at recharges Prayer, or is one that does something else. An object that
 * shows as another by a varbit counts by its own number, as a click names it.
 */
describe('the altars on the map', () => {
    const SQUARES = { x: 128, y: 256 };
    /** The ancient altar's spellbook, the Mage Arena's gods, and the Astral altar's lunar spells, which are not built. */
    const OTHERS = [6552, 2873, 2874, 2875, 17010];
    const PRAY = /^pray([- ]at)?$/i;
    const placed = new Map<number, string>();

    beforeAll(() => {
        // It warns of every square the map does not have
        logger.pinoLogger.level = 'silent';
        const keys: { name: string }[] = JSON.parse(readFileSync('data/config/xteas/435.json', 'utf8'));
        const cache = new Filestore('cache', { xteas: Object.fromEntries(keys.map(key => [key.name, key])) as never });
        const configs = cache.configStore.objectStore.decodeObjectStore();
        const byId = new Map(configs.filter(Boolean).map(config => [config.gameId, config]));
        const offersPrayer = (config: ObjectConfig | undefined): boolean => (config?.options ?? []).some(option => PRAY.test(option ?? ''));
        const altars = new Set(
            [...byId.values()]
                .filter(config => [config, ...(config.configChangeDest ?? []).map(id => byId.get(id))].some(offersPrayer))
                .map(config => config.gameId),
        );
        for (let x = 0; x < SQUARES.x; x++) {
            for (let y = 0; y < SQUARES.y; y++) {
                for (const object of cache.regionStore.getLandscapeFile(x, y)?.landscapeObjects ?? []) {
                    if (altars.has(object.objectId)) {
                        placed.set(object.objectId, `${object.x},${object.y}`);
                    }
                }
            }
        }
    }, 120_000);

    it('all answer a prayer', () => {
        expect(placed.size).toBeGreaterThan(15);
        const listed = [...ALTARS, MONASTERY, NATURE, SHRINE, TRAPPED].map(key => Number(key.replace('rs:object/', '')));
        const dead = [...placed].filter(([id]) => !listed.includes(id) && !OTHERS.includes(id));
        expect(dead).toEqual([]);
        // And none is listed by a number no click can name
        expect(listed.filter(id => !placed.has(id))).toEqual([]);
    });
});
