import type { ItemDetails } from '@engine/config/item-config';
import { Shop } from '@engine/config/shop-config';

/** An item no shop stocks itself, as players sell them to general stores. */
const soldByAPlayer = { key: 'rs:test_item', gameId: 1, value: 100 } as ItemDetails;

describe('shop prices for an item the shop does not stock itself', () => {
    it('lets a general store sell it back at a positive price, never a negative one that pays the buyer', () => {
        const generalStore = new Shop('rs:test_general', 'General Store', true, [], 1.3, 0.4, 0.03);
        generalStore.container.set(0, { itemId: soldByAPlayer.gameId, amount: 1 }, false);

        expect(generalStore.getBuyFromShopPrice(soldByAPlayer)).toBeGreaterThan(0);
    });

    it('is not taken by a specialty shop at all, while a general store takes anything', () => {
        const specialty = new Shop('rs:test_specialty', 'Sword Shop', false, [], 1.0, 0.55, 0.02);
        const generalStore = new Shop('rs:test_general', 'General Store', true, [], 1.3, 0.4, 0.03);

        expect(specialty.buysItem(soldByAPlayer)).toBe(false);
        expect(generalStore.buysItem(soldByAPlayer)).toBe(true);
    });
});

/** The OSRS wiki's worked example: a steel axe (200) at Bob's, 1000/600/20, base 3. */
describe("shop prices at Bob's for a steel axe", () => {
    const steelAxe = { key: 'rs:test_steel_axe', gameId: 2, value: 200 } as ItemDetails;
    const bob = new Shop('rs:test_bob', 'Bob', false, [], 1.0, 0.6, 0.02);
    bob.originalStock.push({ itemKey: steelAxe.key, amount: 3 });

    it('costs 200 at its base 3 and 196 with 4 in stock, and rises as the stock falls', () => {
        expect(bob.getBuyFromShopPrice(steelAxe, 3)).toBe(200);
        expect(bob.getBuyFromShopPrice(steelAxe, 4)).toBe(196);
        expect(bob.getBuyFromShopPrice(steelAxe, 0)).toBe(212);
    });

    it('is bought for 120 at its base 3 and 116 with 4 in stock', () => {
        expect(bob.getSellToShopPrice(steelAxe, 3)).toBe(120);
        expect(bob.getSellToShopPrice(steelAxe, 4)).toBe(116);
    });

    it('never falls below a tenth of its value, nor costs less than a coin', () => {
        expect(bob.getSellToShopPrice(steelAxe, 1000)).toBe(20);
        const pebble = { key: 'rs:test_pebble', gameId: 3, value: 1 } as ItemDetails;
        expect(bob.getBuyFromShopPrice(pebble, 50)).toBe(1);
    });
});
