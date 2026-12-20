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

    it('refuses it at a specialty shop (-1), which the buy and sell handlers then turn away', () => {
        const specialty = new Shop('rs:test_specialty', 'Sword Shop', false, [], 1.0, 0.55, 0.02);

        expect(specialty.getBuyFromShopPrice(soldByAPlayer)).toBe(-1);
        expect(specialty.getSellToShopPrice(soldByAPlayer)).toBe(-1);
    });
});
