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

    it("may leave out some of the other's rows, but only rows it has", () => {
        const cape = { itemKey: 'rs:test_cape', amount: 1 };
        const other = { extends: 'robes', without: ['rs:test_robe'], stock: [cape] } as unknown as ShopConfiguration;
        const wrong = { extends: 'robes', without: ['rs:test_hat'], stock: [cape] } as unknown as ShopConfiguration;

        expect(completed('other', { robes, other })).toEqual({ ...robes, stock: [cape] });
        expect(() => completed('wrong', { robes, wrong })).toThrow('The shop wrong leaves out rs:test_hat, which robes does not have.');
    });

    it('is refused when the other is not there', () => {
        const configs = { lost: { extends: 'nowhere', stock: [] } as unknown as ShopConfiguration };

        expect(() => completed('lost', configs)).toThrow('The shop lost extends nowhere, which is not there.');
    });
});
