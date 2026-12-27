import { readFileSync } from 'fs';
import { logger } from '@runejs/common';
import { Filestore, type LandscapeObject } from '@runejs/filestore';
import { STAIRCASES, STAIRCASE_IDS, spiralLanding } from './staircases';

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
                !spiralLanding(stairs, 'up') &&
                !spiralLanding(stairs, 'down') &&
                !STAIRCASES.some(
                    ({ id, at }) => id === stairs.objectId && at[0] === stairs.x && at[1] === stairs.y && at[2] === stairs.level,
                ),
        );
        expect(nowhere.map(({ objectId, x, y, level }) => `${objectId} at ${x},${y},${level}`)).toEqual([]);
    });

    it('land by the way they are turned where they are spirals, as recorded', () => {
        const recorded: [id: number, at: [number, number, number], way: 'up' | 'down', lands: [number, number, number]][] = [
            // Lumbridge Castle, south and north (OSRS 1723 t8475 to t8537, 1718 t430)
            [1738, [3204, 3207, 0], 'up', [3205, 3209, 1]],
            [1739, [3204, 3207, 1], 'up', [3205, 3209, 2]],
            [1739, [3204, 3207, 1], 'down', [3206, 3208, 0]],
            [1740, [3205, 3208, 2], 'down', [3206, 3208, 1]],
            [1738, [3204, 3229, 0], 'up', [3206, 3229, 1]],
            [1740, [3205, 3229, 2], 'down', [3205, 3228, 1]],
            // The church of Varrock (OSRS 1723 t10837 and t10867, 1843 t6641)
            [1738, [3258, 3487, 0], 'up', [3258, 3486, 1]],
            [1739, [3258, 3487, 2], 'down', [3257, 3487, 1]],
            // Miscellania (OSRS 91 t18539 and t18575)
            [1738, [2613, 3867, 0], 'up', [2615, 3867, 1]],
            [1740, [2614, 3867, 1], 'down', [2614, 3866, 0]],
        ];
        for (const [id, [x, y, level], way, lands] of recorded) {
            const stairs = placed.find(each => each.objectId === id && each.x === x && each.y === y && each.level === level)!;
            expect([id, x, y, way, spiralLanding(stairs, way)]).toEqual([id, x, y, way, lands]);
        }
    });
});
