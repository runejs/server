import { PLANK_TYPES, planksMakeable } from './sawmill.constants';

describe('the sawmill', () => {
    it('charges the 2006 prices, cheapest first', () => {
        expect(PLANK_TYPES.map(type => [type.name, type.price])).toEqual([
            ['Wood', 100],
            ['Oak', 250],
            ['Teak', 500],
            ['Mahogany', 1500],
        ]);
    });

    it('turns each log type into its own plank', () => {
        expect(PLANK_TYPES.map(type => type.plank)).toEqual(['rs:plank', 'rs:oak_plank', 'rs:teak_plank', 'rs:mahogany_plank']);
    });

    describe('how many planks it will make', () => {
        it('is what was asked when logs and coins allow', () => {
            expect(planksMakeable(5, 10, 10000, 100)).toBe(5);
        });

        it('is capped by the logs held', () => {
            expect(planksMakeable(10, 3, 10000, 100)).toBe(3);
        });

        it('is capped by the coins held', () => {
            expect(planksMakeable(10, 10, 250, 100)).toBe(2);
        });

        it('is nothing without coins for even one', () => {
            expect(planksMakeable(1, 10, 99, 100)).toBe(0);
        });

        it('is nothing without logs', () => {
            expect(planksMakeable(1, 0, 10000, 100)).toBe(0);
        });
    });
});
