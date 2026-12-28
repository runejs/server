// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { Position } from '@engine/world/position';
import { wayTo } from './hunt';

describe("the hunters' talisman", () => {
    const here = new Position(2660, 3650, 0);

    it.each([
        [0, 9, 'north'],
        [5, 1, 'north-east'],
        [9, 0, 'east'],
        [1, -30, 'south-east'],
        [0, -4, 'south'],
        [-7, -7, 'south-west'],
        [-4, 0, 'west'],
        [-12, 3, 'north-west'],
    ])('points the way %i east and %i north of its bearer: %s', (east, north, way) => {
        expect(wayTo(here, new Position(here.x + east, here.y + north, 0))).toBe(way);
    });
});
