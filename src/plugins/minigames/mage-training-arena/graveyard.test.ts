import { fruitOf, pointsBetween } from './graveyard';

describe('the Creature Graveyard', () => {
    it('makes one to four fruit of a bone by its kind, as far as the pack holds them', () => {
        expect(fruitOf([1, 1, 1, 1], 28)).toBe(10);
        expect(fruitOf([4, 0, 0, 3], 28)).toBe(16);
        expect(fruitOf([0, 0, 0, 20], 26)).toBe(26);
        expect(fruitOf([0, 0, 0, 0], 28)).toBe(0);
    });

    it('pays for every sixteen, what is left over counted with the next: ten deposits of 26 as recorded', () => {
        const paid = Array.from({ length: 10 }, (_, times) => pointsBetween(times * 26, (times + 1) * 26));
        expect(paid).toEqual([1, 2, 1, 2, 2, 1, 2, 2, 1, 2]);
    });
});
