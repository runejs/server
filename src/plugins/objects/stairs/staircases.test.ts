import { readFileSync } from 'fs';
import { logger } from '@runejs/common';
import { Filestore, type LandscapeObject } from '@runejs/filestore';
import { STAIRCASES, STAIRCASE_IDS, STRAIGHT_UP_OR_DOWN_IDS, spiralLanding } from './staircases';

/** Every staircase on the 435's map that can be climbed leads somewhere. */
describe('the staircases on the map', () => {
    const SQUARES = { x: 128, y: 256 };
    const placed: LandscapeObject[] = [];

    beforeAll(() => {
        // It warns of every square the map does not have
        logger.pinoLogger.level = 'silent';
        const keys: { name: string }[] = JSON.parse(readFileSync('data/config/xteas/435.json', 'utf8'));
        const cache = new Filestore('cache', { xteas: Object.fromEntries(keys.map(key => [key.name, key])) as never });
        for (let x = 0; x < SQUARES.x; x++) {
            for (let y = 0; y < SQUARES.y; y++) {
                try {
                    const { landscapeObjects } = cache.regionStore.getLandscapeFile(x, y) ?? { landscapeObjects: [] };
                    placed.push(...landscapeObjects.filter(({ objectId }) => STAIRCASE_IDS.includes(objectId)));
                } catch {
                    // No key for the square
                }
            }
        }
    }, 120_000);

    it('have a landing each', () => {
        expect(placed.length).toBeGreaterThan(150);
        const nowhere = placed.filter(
            stairs =>
                !STRAIGHT_UP_OR_DOWN_IDS.includes(stairs.objectId) &&
                !spiralLanding(stairs, 'up') &&
                !spiralLanding(stairs, 'down') &&
                !STAIRCASES.some(
                    ({ id, at }) => id === stairs.objectId && at[0] === stairs.x && at[1] === stairs.y && at[2] === stairs.level,
                ),
        );
        expect(nowhere.map(({ objectId, x, y, level }) => `${objectId} at ${x},${y},${level}`)).toEqual([]);
    });
});
