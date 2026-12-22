import { readFileSync } from 'fs';
import { logger } from '@runejs/common';
import { Filestore, type LandscapeObject, type ObjectConfig } from '@runejs/filestore';
import { boxes, chat, left, scrolls, signposts } from '../../../../data/config/signs.json';

/**
 * Every sign, notice board and set of footprints on the 435's map says something: it is in signs.json, or left to the quest
 * or minigame it belongs to.
 */
describe('the signs on the map', () => {
    const SIGN = /\bsign(post)?\b|^notice ?board$|^plaque$|^stone tablet$|^footprints$/i;
    const SQUARES = { x: 128, y: 256 };
    const listed = [...chat, ...boxes, ...scrolls];
    const leftOut = left.flatMap(({ objects }) => objects);
    const placed: LandscapeObject[] = [];
    let configOf: (id: number) => ObjectConfig | null;
    const optionsOf = (id: number): string[] => (configOf(id)?.options ?? []).filter(Boolean).map(option => option.toLowerCase());

    beforeAll(() => {
        // It warns of every square the map does not have
        logger.pinoLogger.level = 'silent';
        const keys: { name: string }[] = JSON.parse(readFileSync('data/config/xteas/435.json', 'utf8'));
        const cache = new Filestore('cache', { xteas: Object.fromEntries(keys.map(key => [key.name, key])) as never });
        const known = new Map<number, ObjectConfig | null>();
        configOf = id => {
            if (!known.has(id)) {
                known.set(id, cache.configStore.objectStore.getObject(id));
            }
            return known.get(id)!;
        };
        for (let x = 0; x < SQUARES.x; x++) {
            for (let y = 0; y < SQUARES.y; y++) {
                const objects = cache.regionStore.getLandscapeFile(x, y)?.landscapeObjects ?? [];
                placed.push(
                    ...objects.filter(({ objectId }) => SIGN.test(configOf(objectId)?.name ?? '') && optionsOf(objectId).length > 0),
                );
            }
        }
    }, 120_000);

    it('each say something for each of their options, or are left to somebody', () => {
        expect(placed.length).toBeGreaterThan(80);
        const silent = placed.flatMap(({ objectId, x, y }) =>
            optionsOf(objectId)
                .filter(option => {
                    if (leftOut.includes(objectId)) {
                        return false;
                    }
                    return objectId === signposts.object
                        ? !signposts.at.some(sign => sign.x === x && sign.y === y)
                        : !listed.some(sign => sign.objects.includes(objectId) && sign.option === option);
                })
                .map(option => `${objectId} ${configOf(objectId)?.name} at ${x},${y}: ${option}`),
        );
        expect(silent).toEqual([]);
    });

    it('has no signpost where there is none', () => {
        const standing = placed.filter(({ objectId }) => objectId === signposts.object).map(({ x, y }) => `${x},${y}`);
        expect(signposts.at.map(({ x, y }) => `${x},${y}`).sort()).toEqual(standing.sort());
    });

    it('lists only options the cache has', () => {
        expect(listed.filter(({ objects, option }) => objects.some(id => !optionsOf(id).includes(option)))).toEqual([]);
    });

    it('fits the scroll', () => {
        expect(scrolls.filter(({ lines }) => lines.length > 12)).toEqual([]);
    });
});
