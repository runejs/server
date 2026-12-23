import type { LandscapeObject } from '@runejs/filestore';
import { CollisionMap } from './collision-map';

const FLAT = 22;
const BLOCKED_FLOOR = 0x200000;

/** As the 435 cache has them. */
const mockConfigs: Record<number, object> = {
    // Trollheim's rocks: "Climb", and nothing said about being clickable
    3790: { solid: true, hasOptions: false, options: ['Climb', null], rendering: { objectModels: [1], objectModelTypes: [22] } },
    // Drawn as a whole object, without options, and denied by the cache (opcode 19), which the config does not tell
    6617: { solid: true, hasOptions: false, rendering: { objectModels: [1], objectModelTypes: null } },
    // Said outright to be clickable
    1: { solid: true, hasOptions: true, rendering: {} },
    // A pattern on the floor
    2: { solid: true, hasOptions: false, rendering: { objectModels: [1], objectModelTypes: [22] } },
    // Clickable, but walked over
    3: { solid: false, hasOptions: false, options: ['Search'], rendering: {} },
};

jest.mock('@engine/config/config-handler', () => ({ findObject: (id: number) => mockConfigs[id] }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

describe('an object lying on the floor', () => {
    const flagsUnder = (objectId: number): number => {
        const map = new CollisionMap(0, 0, 0, { chunk: {} as never });
        map.markGameObject({ objectId, x: 50, y: 50, level: 0, type: FLAT, orientation: 0 } as LandscapeObject, true);
        return map.adjacency[50 - map.insetX][50 - map.insetY] ?? 0;
    };

    it.each([
        [3790, 'has options'],
        [1, 'is said to be clickable'],
    ])('blocks the way when it can be clicked: %i, which %s', id => {
        expect(flagsUnder(id)).toBe(BLOCKED_FLOOR);
    });

    it.each([
        [2, 'has nothing to click'],
        [6617, 'has nothing to click either'],
        [3, 'is not solid'],
    ])('is walked over otherwise: %i, which %s', id => {
        expect(flagsUnder(id)).toBe(0);
    });
});
