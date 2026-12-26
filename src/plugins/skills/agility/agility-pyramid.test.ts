import * as data from '../../../../data/config/agility/agility-pyramid.json';
import { obstacleAt } from './agility-pyramid.plugin';

/** The Agility Pyramid's obstacles by the objects at their ends, which all have an option (the 435 map's tiles). */
describe("the Agility Pyramid's objects", () => {
    it.each([
        ['ledge', 10887, 3360, 2831, 1, '3362,2831,1'],
        ['ledge', 10860, 3366, 2851, 1, '3364,2851,1'],
        ['ledge', 10889, 3358, 2845, 3, '3358,2843,3'],
        ['plank', 10867, 3365, 2835, 3, '3370,2835,3'],
        ['plank', 10867, 3375, 2840, 1, '3375,2845,1'],
        ['gapCross', 10863, 3357, 2836, 2, '3356,2837,2'],
        ['gapCross', 10885, 3356, 2839, 2, '3356,2837,2'],
        ['gapCross', 10864, 3364, 2849, 2, '3360,2849,2'],
        ['gapCross', 10864, 3367, 2832, 1, '3370,2831,1'],
        ['gapCross', 10863, 3372, 2832, 1, '3370,2831,1'],
    ] as const)('%s %i at %i,%i,%i is of the obstacle at %s', (kind, _object, x, y, level, of) => {
        expect(obstacleAt(kind, { x, y, level })).toMatchObject(data.obstacles[of]);
    });

    it('finds each of the lap by its own tile', () => {
        for (const [at, { kind, from }] of Object.entries(data.obstacles)) {
            const [x, y, level] = at.split(',').map(Number);
            expect([at, obstacleAt(kind as never, { x, y, level })?.from]).toEqual([at, from]);
        }
    });
});
