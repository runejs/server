import * as items from '../../../../data/config/item-registry.json';
import { FINDS } from './ham-members.plugin';

describe("what the H.A.M. members' pockets hold", () => {
    it('is things there are, 98 in 100 of the OSRS wiki without its clue scroll', () => {
        const ids = items.ids as Record<string, number>;
        expect(FINDS.filter(({ item }) => ids[item] === undefined)).toEqual([]);
        expect(FINDS.reduce((sum, { weight }) => sum + weight, 0)).toBeCloseTo(98);
    });
});
