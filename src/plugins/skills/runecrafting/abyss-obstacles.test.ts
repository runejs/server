import { succeeds } from './abyss-obstacles.plugin';

describe("an Abyss obstacle's odds", () => {
    const passes = (level: number, tries = 20_000): number => {
        let passed = 0;
        for (let i = 0; i < tries; i++) {
            passed += succeeds(level) ? 1 : 0;
        }
        return passed / tries;
    };

    it('are level + 1 in a hundred, and certain at 99', () => {
        expect(passes(99)).toBe(1);
        expect(passes(49)).toBeCloseTo(0.5, 1);
        expect(passes(1)).toBeGreaterThan(0.01);
        expect(passes(1)).toBeLessThan(0.03);
    });
});
