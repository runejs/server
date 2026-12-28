import { ROUND_GUARDS, onRound, roundOf } from './storeroom-rounds';
import recorded from './storeroom-rounds.recorded.json';

describe("the storeroom guards' rounds", () => {
    it.each(ROUND_GUARDS)('%s stands where OSRS 739 saw him, at every tick of 240', guard => {
        const seen = Object.entries((recorded as unknown as Record<string, Record<string, [number, number]>>)[guard]);
        expect(seen.length).toBeGreaterThan(40);
        for (const [clock, [x, y]] of seen) {
            expect([clock, onRound(guard, Number(clock))]).toEqual([clock, { x, y }]);
        }
    });

    it('is a tile a tick, all the way round', () => {
        for (const guard of ROUND_GUARDS) {
            for (let clock = 0; clock < roundOf(guard); clock++) {
                const [from, to] = [onRound(guard, clock), onRound(guard, clock + 1)];
                expect(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))).toBe(1);
            }
        }
        expect(ROUND_GUARDS.map(roundOf)).toEqual([24, 16, 14, 24, 22, 24, 18, 22]);
    });
});
