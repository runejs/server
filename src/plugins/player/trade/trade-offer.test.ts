import { MAX_STACK } from '@engine/world/actor/player/item-amount';
import type { Item } from '@engine/world/items/item';
import { inventoryLessOffer, offerItems, offerLess, offerMore, offerStillHeld, settle } from './trade-offer';

const COINS = 995;
const SWORD = 1277;
const LOBSTER = 379;
const stacks = (itemId: number) => itemId === COINS;

const inventory = (...items: (Item | null)[]): (Item | null)[] => [...items, ...new Array(28 - items.length).fill(null)];

describe('a trade offer', () => {
    const held = inventory(
        { itemId: COINS, amount: 100 },
        { itemId: SWORD, amount: 1 },
        null,
        { itemId: SWORD, amount: 1 },
        { itemId: SWORD, amount: 1 },
    );

    it('offers from a stack, never more than it holds', () => {
        let offer = offerMore(held, [], 0, 30, stacks);
        offer = offerMore(held, offer, 0, 500, stacks);
        expect(offer).toEqual([{ slot: 0, itemId: COINS, amount: 100 }]);
        expect(offerMore(held, offer, 0, 1, stacks)).toBe(offer);
    });

    it('offers items that do not stack one slot at a time, the clicked one first', () => {
        const offer = offerMore(held, [], 3, 2, stacks);
        expect(offer.map(entry => entry.slot)).toEqual([3, 1]);
        expect(offerMore(held, offer, 1, 10, stacks).map(entry => entry.slot)).toEqual([3, 1, 4]);
    });

    it('takes back from a stack, and drops it at nothing', () => {
        const offer = offerMore(held, [], 0, 100, stacks);
        expect(offerLess(offer, 0, 40, stacks)).toEqual([{ slot: 0, itemId: COINS, amount: 60 }]);
        expect(offerLess(offer, 0, MAX_STACK, stacks)).toEqual([]);
    });

    it('takes back items that do not stack by count, the clicked one first', () => {
        const offer = offerMore(held, offerMore(held, [], 0, 5, stacks), 1, 3, stacks);
        expect(offerLess(offer, 2, 1, stacks).map(entry => entry.slot)).toEqual([0, 1, 4]);
        expect(offerLess(offer, 2, 2, stacks).map(entry => entry.slot)).toEqual([0, 4]);
        expect(offerLess(offer, 1, 10, stacks).map(entry => entry.slot)).toEqual([0]);
    });

    it('is shown as the inventory less the offer, and as its items', () => {
        const offer = offerMore(held, offerMore(held, [], 0, 30, stacks), 1, 1, stacks);
        const shown = inventoryLessOffer(held, offer);
        expect(shown[0]).toEqual({ itemId: COINS, amount: 70 });
        expect(shown[1]).toBeNull();
        expect(shown[3]).toEqual({ itemId: SWORD, amount: 1 });
        expect(offerItems(held, offer)).toEqual([
            { itemId: COINS, amount: 30 },
            { itemId: SWORD, amount: 1 },
        ]);
    });

    it('fails once an offered slot no longer holds what was offered', () => {
        const offer = offerMore(held, [], 0, 50, stacks);
        expect(offerStillHeld(held, offer)).toBe(true);
        expect(offerStillHeld(inventory({ itemId: COINS, amount: 49 }), offer)).toBe(false);
        expect(offerStillHeld(inventory({ itemId: LOBSTER, amount: 1 }), offer)).toBe(false);
    });
});

describe('settling a trade', () => {
    it('gives each side the other offer, stacking stacks, and takes its own', () => {
        const first = inventory({ itemId: COINS, amount: 100 }, { itemId: SWORD, amount: 1 });
        const second = inventory({ itemId: LOBSTER, amount: 1 }, { itemId: COINS, amount: 5 });
        const firstOffer = offerMore(first, [], 0, 40, stacks);
        const secondOffer = offerMore(second, offerMore(second, [], 0, 1, stacks), 1, 5, stacks);
        const settled = settle(first, firstOffer, second, secondOffer, stacks);
        expect(settled).toEqual({
            settled: true,
            first: inventory({ itemId: COINS, amount: 65 }, { itemId: SWORD, amount: 1 }, { itemId: LOBSTER, amount: 1 }),
            // Its own coins all went, so the coins it gets take the first free slot
            second: inventory({ itemId: COINS, amount: 40 }),
        });
    });

    it('counts the slots a side frees by its own offer', () => {
        const full = new Array(28).fill(null).map(() => ({ itemId: SWORD, amount: 1 }));
        const other = inventory({ itemId: LOBSTER, amount: 1 });
        const settled = settle(full, offerMore(full, [], 0, 1, stacks), other, offerMore(other, [], 0, 1, stacks), stacks);
        expect(settled.settled).toBe(true);
    });

    it('says which side lacks the space, and changes nothing', () => {
        const full = new Array(28).fill(null).map(() => ({ itemId: SWORD, amount: 1 }));
        const other = inventory({ itemId: LOBSTER, amount: 1 });
        expect(settle(full, [], other, offerMore(other, [], 0, 1, stacks), stacks)).toEqual({ settled: false, lacksSpace: 'first' });
        expect(settle(other, offerMore(other, [], 0, 1, stacks), full, [], stacks)).toEqual({ settled: false, lacksSpace: 'second' });
        expect(full.every(item => item?.itemId === SWORD)).toBe(true);
    });

    it('refuses a stack that would pass the most a stack holds', () => {
        const rich = inventory({ itemId: COINS, amount: MAX_STACK - 10 });
        const giver = inventory({ itemId: COINS, amount: 11 });
        expect(settle(rich, [], giver, offerMore(giver, [], 0, 11, stacks), stacks)).toEqual({ settled: false, lacksSpace: 'first' });
        expect(settle(rich, [], giver, offerMore(giver, [], 0, 10, stacks), stacks).settled).toBe(true);
    });
});
