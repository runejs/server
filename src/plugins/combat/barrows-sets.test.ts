jest.mock('@engine/config/config-handler', () => ({ itemFamilies: { isBroken: () => false, familyOf: () => undefined } }));

import { dharokMultiplier } from './barrows-sets.plugin';

describe("Dharok's set", () => {
    it('adds nothing at full hitpoints', () => {
        expect(dharokMultiplier(99, 99)).toBe(1);
    });

    it('raises the maximum by the share lost times the share of a hundred the level is', () => {
        // 79 of 99 lost: 1 + 0.79 x 0.99
        expect(dharokMultiplier(99, 20)).toBeCloseTo(1.7821, 4);
        // Near death at 99: nearly doubled
        expect(dharokMultiplier(99, 1)).toBeCloseTo(1.9702, 4);
        // A lower level gains less for the same share
        expect(dharokMultiplier(50, 10)).toBeCloseTo(1.2, 4);
    });

    it('takes a boost above the level as nothing lost', () => {
        expect(dharokMultiplier(99, 110)).toBe(1);
    });
});
