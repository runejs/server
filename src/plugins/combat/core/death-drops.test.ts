import { divideOnDeath } from './death-drops';

jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn() }));
jest.mock('../prayer/prayers', () => ({ isPraying: jest.fn(() => false) }));

describe('dividing a dead player’s things', () => {
    it('should keep the three priciest units and lose the rest', () => {
        const { kept, lost } = divideOnDeath(
            [
                { itemId: 1, amount: 1, value: 100 },
                { itemId: 2, amount: 1, value: 50 },
                { itemId: 3, amount: 1, value: 10 },
                { itemId: 4, amount: 1, value: 5 },
            ],
            3,
        );

        expect(kept).toEqual([
            { itemId: 1, amount: 1 },
            { itemId: 2, amount: 1 },
            { itemId: 3, amount: 1 },
        ]);
        expect(lost).toEqual([{ itemId: 4, amount: 1 }]);
    });

    it('should count a stack a unit at a time, keeping part of it', () => {
        const { kept, lost } = divideOnDeath(
            [
                { itemId: 1, amount: 1, value: 100 },
                { itemId: 2, amount: 10, value: 50 },
            ],
            3,
        );

        expect(kept).toEqual([
            { itemId: 1, amount: 1 },
            { itemId: 2, amount: 2 },
        ]);
        expect(lost).toEqual([{ itemId: 2, amount: 8 }]);
    });

    it('should keep nothing when nothing is kept', () => {
        const { kept, lost } = divideOnDeath([{ itemId: 1, amount: 3, value: 100 }], 0);

        expect(kept).toEqual([]);
        expect(lost).toEqual([{ itemId: 1, amount: 3 }]);
    });
});
