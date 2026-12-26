import { LEVELS, pointsFor } from './chamber';

describe('the points of the Enchanting Chamber', () => {
    const plain = { dragonstone: false, tenth: false, hasBonus: false };

    it("are Jagex's table of 9 December 2006", () => {
        const levels = Object.values(LEVELS).map(({ level }) => level);
        expect(levels.map(level => pointsFor(level, plain))).toEqual([1, 1, 1, 1, 1, 1]);
        expect(levels.map(level => pointsFor(level, { ...plain, dragonstone: true }))).toEqual([2, 4, 6, 8, 10, 12]);
        expect(levels.map(level => pointsFor(level, { ...plain, tenth: true }) - 1)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it("have one more for the bonus shape, whatever the spell, on top of the tenth's", () => {
        expect(pointsFor(1, { ...plain, hasBonus: true })).toBe(2);
        expect(pointsFor(6, { ...plain, hasBonus: true })).toBe(2);
        expect(pointsFor(6, { dragonstone: false, tenth: true, hasBonus: true })).toBe(8);
    });
});
