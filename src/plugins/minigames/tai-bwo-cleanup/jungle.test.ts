import { goTicks } from './jungle.plugin';

describe('a go at the jungle', () => {
    // Recorded at 85 and in the seventies (OSRS, captures 1858 and 1102); the ends are the OSRS wiki's
    it.each([
        [10, 16],
        [20, 15],
        [75, 10],
        [85, 9],
        [90, 8],
        [99, 8],
    ])('takes at level %i %i ticks', (level, ticks) => {
        expect(goTicks(level)).toBe(ticks);
    });
});
