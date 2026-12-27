// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { seedRandom } from '@engine/util/rng';
import { BRANCH, BUSH, LOG, drawsBlossoms } from './bloom';

describe('the bloom', () => {
    const CASTS = 2000;
    const often = (bare: Parameters<typeof drawsBlossoms>[0]): number[] => {
        const casts = Array.from({ length: CASTS }, () => drawsBlossoms(bare));
        return bare.map((_, nth) => casts.filter(cast => cast[nth]).length / CASTS);
    };

    beforeEach(() => seedRandom(113));

    it('takes the first log for certain, wherever it stands among the rest, and all else one time in two', () => {
        const [branch, first, second, bush] = often([BRANCH, LOG, LOG, BUSH]);
        expect(first).toBe(1);
        for (const other of [branch, second, bush]) {
            expect(other).toBeGreaterThan(0.45);
            expect(other).toBeLessThan(0.55);
        }
    });

    it('may give nothing where there is no log', () => {
        const casts = Array.from({ length: CASTS }, () => drawsBlossoms([BRANCH, BUSH]));
        const nothing = casts.filter(cast => !cast.includes(true)).length / CASTS;
        expect(nothing).toBeGreaterThan(0.2);
        expect(nothing).toBeLessThan(0.3);
        expect(drawsBlossoms([])).toEqual([]);
    });
});
