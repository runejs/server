import { seedRandom, unseedRandom } from '@engine/util/rng';
import { RING_NEST_CONTENTS, SEED_NEST_CONTENTS, nestContents, pickWeighted } from './birds-nest.constants';

describe('what a searched nest holds', () => {
    it('is the egg the nest was carrying', () => {
        expect(nestContents('rs:birds_nest_red_egg')).toBe('rs:birds_egg_red');
        expect(nestContents('rs:birds_nest_green_egg')).toBe('rs:birds_egg_green');
        expect(nestContents('rs:birds_nest_blue_egg')).toBe('rs:birds_egg_blue');
    });

    it('is nothing for an empty nest', () => {
        expect(nestContents('rs:birds_nest_empty')).toBeNull();
    });

    describe('rolled contents, over many searches', () => {
        const ROLLS = 20000;
        const tally = (seed: number, table: Parameters<typeof pickWeighted>[0]): Record<string, number> => {
            seedRandom(seed);
            const counts: Record<string, number> = {};
            for (let i = 0; i < ROLLS; i++) {
                const item = pickWeighted(table);
                counts[item] = (counts[item] ?? 0) + 1;
            }
            unseedRandom();
            return counts;
        };

        it('seed nests are mostly acorns, with a magic seed a rare prize', () => {
            const counts = tally(7, SEED_NEST_CONTENTS);
            const total = SEED_NEST_CONTENTS.reduce((sum, entry) => sum + entry.weight, 0);
            expect(counts['rs:acorn'] / ROLLS).toBeCloseTo(40 / total, 1);
            expect(counts['rs:magic_seed']).toBeGreaterThan(0);
            expect(counts['rs:magic_seed']).toBeLessThan(counts['rs:acorn']);
        });

        it('ring nests are mostly gold, with a diamond ring rarest', () => {
            const counts = tally(8, RING_NEST_CONTENTS);
            expect(counts['rs:gold_ring']).toBeGreaterThan(counts['rs:sapphire_ring']);
            expect(counts['rs:diamond_ring']).toBeGreaterThan(0);
            expect(counts['rs:diamond_ring']).toBeLessThan(counts['rs:ruby_ring']);
        });

        it('only ever yields items from the table', () => {
            const counts = tally(9, SEED_NEST_CONTENTS);
            const allowed = new Set(SEED_NEST_CONTENTS.map(entry => entry.item));
            for (const item of Object.keys(counts)) {
                expect(allowed.has(item)).toBe(true);
            }
        });

        it('is the same run for the same seed', () => {
            expect(tally(10, RING_NEST_CONTENTS)).toEqual(tally(10, RING_NEST_CONTENTS));
        });
    });
});
