import * as items from '../../../../data/config/item-registry.json';
import { CLUE_SCROLL, FINDS } from './ham-members.plugin';

describe("what the H.A.M. members' pockets hold", () => {
    it('is things there are, and a clue scroll 2 times in 100', () => {
        const ids = items.ids as Record<string, number>;
        expect(FINDS.filter(({ item }) => item !== CLUE_SCROLL && ids[item] === undefined)).toEqual([]);
        expect(FINDS.reduce((sum, { weight }) => sum + weight, 0)).toBeCloseTo(100);
        expect(FINDS.find(({ item }) => item === CLUE_SCROLL)?.weight).toBe(2);
    });
});
