import type { ItemDetails } from '@engine/config/item-config';
import { Shop } from '@engine/config/shop-config';
import * as shops from '../../../data/config/shops/lost-city-377.json';
import * as aubury from '../../../data/config/shops/varrock/auburys-rune-shop.json';

const amounts = (stock: { itemKey: string; amount: number }[]): Record<string, number> =>
    Object.fromEntries(stock.map(({ itemKey, amount }) => [itemKey, amount]));

describe('shops checked against the RuneScape wiki of 2006 and 2007', () => {
    it('Aubury has 5,000 of each common rune and 250 of the others, and his last chaos rune costs 112, not 315', () => {
        const { stock, shop_sell_rate, shop_buy_rate, rate_modifier } = aubury['rs:auburys_rune_shop'];
        expect(amounts(stock)).toEqual({
            'rs:fire_rune': 5000,
            'rs:water_rune': 5000,
            'rs:air_rune': 5000,
            'rs:earth_rune': 5000,
            'rs:mind_rune': 5000,
            'rs:body_rune': 5000,
            'rs:chaos_rune': 250,
            'rs:death_rune': 250,
        });
        const shop = new Shop('rs:test_aubury', 'Aubury', false, [], shop_sell_rate, shop_buy_rate, rate_modifier);
        shop.originalStock.push(...stock);
        const chaos = { key: 'rs:chaos_rune', gameId: 562, value: 90 } as ItemDetails;
        expect(shop.getBuyFromShopPrice(chaos, 250)).toBe(90);
        expect(shop.getBuyFromShopPrice(chaos, 1)).toBe(112);
    });

    it('Lowe has mithril and adamant arrows', () => {
        expect(amounts(shops['rs:shop/archeryshop'].stock)).toMatchObject({ 'rs:mithril_arrow': 800, 'rs:adamant_arrow': 600 });
    });

    it.each([
        ['Varrock', shops['rs:shop/generalshop2']],
        ['Al Kharid', shops['rs:shop/generalshop3']],
        ['Falador', shops['rs:shop/generalshop4']],
        ['Edgeville', shops['rs:shop/generalshop5']],
        ['Rimmington', shops['rs:shop/generalshop6']],
    ])("%s's general store has a security book", (_, { stock }) => {
        expect(amounts(stock)['rs:security_book']).toBe(5);
    });
});
