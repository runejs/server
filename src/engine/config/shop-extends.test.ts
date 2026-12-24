import { type ShopConfiguration, completed } from './shop-config';

const robes: ShopConfiguration = {
    name: 'Robes',
    shop_sell_rate: 1.0,
    rate_modifier: 0.001,
    stock: [{ itemKey: 'rs:test_robe', amount: 1000, restock: 100 }],
};

describe('a shop that extends another', () => {
    it("has the other's name and prices, and its own rows after the other's", () => {
        const cape = { itemKey: 'rs:test_cape', amount: 1, restock: 1, with: 'rs:test_hood' };
        const configs = { robes, withCape: { extends: 'robes', stock: [cape] } as unknown as ShopConfiguration };

        expect(completed('withCape', configs)).toEqual({ ...robes, stock: [...robes.stock, cape] });
        expect(configs.robes.stock).toHaveLength(1);
    });

    it('is refused when the other is not there', () => {
        const configs = { lost: { extends: 'nowhere', stock: [] } as unknown as ShopConfiguration };

        expect(() => completed('lost', configs)).toThrow('The shop lost extends nowhere, which is not there.');
    });
});
