jest.mock('@engine/config/config-handler', () => ({
    findItem: (id: number) => ({
        gameId: id,
        stackable: id === 995,
        bankNoteId: undefined,
        weight: id === 995 ? undefined : 2,
        equipmentData: id === 88 ? { wornWeight: -4 } : undefined,
    }),
}));

import { MAX_STACK } from './item';
import { ItemContainer } from './item-container';

describe('stacking in a container', () => {
    it('merges stacks of the same id with the same data, or none', () => {
        const pack = new ItemContainer(28);
        pack.add({ itemId: 995, amount: 10 });
        pack.add({ itemId: 995, amount: 5 });
        expect(pack.items.filter(Boolean)).toEqual([{ itemId: 995, amount: 15 }]);
    });

    it('keeps stacks with different data apart, even of a stackable item', () => {
        const pack = new ItemContainer(28);
        pack.add({ itemId: 995, amount: 10, data: { durability: 7 } });
        pack.add({ itemId: 995, amount: 5, data: { durability: 3 } });
        pack.add({ itemId: 995, amount: 1 });
        pack.add({ itemId: 995, amount: 2, data: { durability: 7 } });
        expect(pack.items.filter(Boolean)).toEqual([
            { itemId: 995, amount: 12, data: { durability: 7 } },
            { itemId: 995, amount: 5, data: { durability: 3 } },
            { itemId: 995, amount: 1 },
        ]);
    });

    it('keeps the data of the stack it merges into, in the bank as well', () => {
        const bank = new ItemContainer(352);
        bank.addStacking({ itemId: 4716, amount: 1, data: { durability: 580 } });
        bank.addStacking({ itemId: 4716, amount: 1, data: { durability: 580 } });
        bank.addStacking({ itemId: 4716, amount: 1, data: { durability: 999 } });
        expect(bank.items.filter(Boolean)).toEqual([
            { itemId: 4716, amount: 2, data: { durability: 580 } },
            { itemId: 4716, amount: 1, data: { durability: 999 } },
        ]);
    });
});

describe('the most a stack holds', () => {
    const COINS = 995;

    it.each(['add', 'addStacking'] as const)('is never gone beyond by %s: nothing is put in, and nothing lost', how => {
        const pack = new ItemContainer(28);
        pack.add({ itemId: COINS, amount: MAX_STACK - 5 });
        expect(pack.canFit({ itemId: COINS, amount: 6 })).toBe(false);
        expect(pack[how]({ itemId: COINS, amount: 6 })).toBeNull();
        expect(pack.items.filter(Boolean)).toEqual([{ itemId: COINS, amount: MAX_STACK - 5 }]);
        expect(pack.canFit({ itemId: COINS, amount: 5 })).toBe(true);
        expect(pack[how]({ itemId: COINS, amount: 5 })?.item.amount).toBe(MAX_STACK);
    });

    it('is asked of the very stack an item would go on: with other data it wants a place of its own', () => {
        const bank = new ItemContainer(2);
        bank.addStacking({ itemId: 4716, amount: 1, data: { durability: 580 } });
        bank.addStacking({ itemId: COINS, amount: 1 });
        // A full bank: the fresh one does not go on the worn one's stack
        expect(bank.canFit({ itemId: 4716, amount: 1 }, true)).toBe(false);
        expect(bank.addStacking({ itemId: 4716, amount: 1 })).toBeNull();
        expect(bank.canFit({ itemId: 4716, amount: 3, data: { durability: 580 } }, true)).toBe(true);
    });
});

describe('what a container weighs', () => {
    it('counts a thing worn by its worn weight, where it has one', () => {
        const held = new ItemContainer(14);
        for (const itemId of [88, 1127, 995]) {
            held.add({ itemId, amount: 1 });
        }
        expect([held.weight(), held.weight(true)]).toEqual([4, -2]);
    });
});

describe('a container filled at once', () => {
    it('has its other slots empty, and not nothing at all, when there are fewer things than slots', () => {
        const pack = new ItemContainer(5);
        pack.setAll([{ itemId: 995, amount: 250 }, null]);
        expect(pack.items).toEqual([{ itemId: 995, amount: 250 }, null, null, null, null]);
        expect(pack.items.every(item => item !== undefined)).toBe(true);
    });
});
