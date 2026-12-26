import { CUPBOARDS, THINGS, pricesFrom, thingIn, worthOf } from './playground';

describe("the Alchemists' Playground", () => {
    it('has its five things side by side, clockwise in the order of the list, and three cupboards empty', () => {
        const inOrder = (begins: number): (string | undefined)[] => CUPBOARDS.map((_, cupboard) => thingIn(cupboard, begins)?.name);
        const names = THINGS.map(({ name }) => name);
        expect(inOrder(0)).toEqual([...names, undefined, undefined, undefined]);
        // One cupboard on
        expect(inOrder(1)).toEqual([undefined, ...names, undefined, undefined]);
        expect(inOrder(6)).toEqual([names[2], names[3], names[4], undefined, undefined, undefined, names[0], names[1]]);
    });

    it('has only the five sets of values that are recorded: one ring, begun anywhere', () => {
        const recorded = [
            [8, 5, 1, 30, 15],
            [15, 8, 5, 1, 30],
            [5, 1, 30, 15, 8],
        ];
        const all = [0, 1, 2, 3, 4].map(pricesFrom);
        recorded.forEach(prices => expect(all).toContainEqual(prices));
        all.forEach(prices => expect([...prices].sort((one, other) => one - other)).toEqual([1, 5, 8, 15, 30]));
    });

    it('pays a point for each full hundred, two experience a coin and a tenth back', () => {
        expect(worthOf(572)).toEqual({ points: 5, experience: 1_144, back: 57 });
        expect(worthOf(1_033)).toEqual({ points: 10, experience: 2_066, back: 103 });
        expect(worthOf(99)).toEqual({ points: 0, experience: 198, back: 9 });
    });
});
