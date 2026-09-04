import { seedRandom, unseedRandom } from '@engine/util/rng';
import { rollBirdsNestType } from './harvest-roll';

jest.mock('@engine/config/config-handler', () => ({
    findItem: (configId: string) => {
        const ids: Record<string, number> = {
            'rs:birds_nest_red_egg': 5070,
            'rs:birds_nest_green_egg': 5071,
            'rs:birds_nest_blue_egg': 5072,
            'rs:birds_nest_seeds': 5073,
            'rs:birds_nest_ring': 5074,
        };
        return configId in ids ? { gameId: ids[configId] } : null;
    },
}));

describe('which nest falls', () => {
    const ROLLS = 20000;
    let counts: Record<number, number>;

    beforeAll(() => {
        seedRandom(99);
        counts = {};
        for (let i = 0; i < ROLLS; i++) {
            const { itemId } = rollBirdsNestType();
            counts[itemId] = (counts[itemId] ?? 0) + 1;
        }
        unseedRandom();
    });

    it('is seeds about two times in three', () => {
        expect(counts[5073] / ROLLS).toBeCloseTo(0.65, 1);
    });

    it('is a ring about a third of the time', () => {
        expect(counts[5074] / ROLLS).toBeCloseTo(0.32, 1);
    });

    it('is an egg one time in a hundred, of any colour', () => {
        expect((counts[5070] + counts[5071] + counts[5072]) / ROLLS).toBeCloseTo(0.03, 1);
        expect(counts[5070]).toBeGreaterThan(0);
        expect(counts[5071]).toBeGreaterThan(0);
        expect(counts[5072]).toBeGreaterThan(0);
    });

    it('is never empty', () => {
        expect(counts[5075]).toBeUndefined();
    });
});
