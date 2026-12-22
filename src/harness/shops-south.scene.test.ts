import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { findItem, findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { shopPurchaseValueHandler } from '@plugins/items/shopping/item-value.plugin';
import { buyFromShop, sellToShop } from '@plugins/items/shopping/shop-trade';
import { type ShopVisit, visitShops } from './util/shop-visits';

const STICKS = 'rs:trading_sticks';
const TOKKUL = 'rs:tokkul';

const visits: ShopVisit[] = [
    { keeper: 'rs:daga', shop: 'rs:shop/mm_scimitar_shop', title: "Daga's Scimitar Smithy", item: 'rs:steel_scimitar', price: 400 },
    { keeper: 'rs:hamab', shop: 'rs:shop/mm_crafting_shop', title: "Hamab's Crafting Emporium", item: 'rs:m_amulet_mould', price: 10 },
    { keeper: 'rs:ifaba', shop: 'rs:shop/mm_general_shop', title: "Ifaba's General Store", item: 'rs:rope', price: 18 },
    { keeper: 'rs:solihib', shop: 'rs:shop/mm_food_shop', title: "Solihib's Food Stall", item: 'rs:monkey_bar', price: 50 },
    { keeper: 'rs:tutab', shop: 'rs:shop/mm_magic_shop', title: "Tutab's Magical Market", item: 'rs:monkey_dentures', price: 10 },
    { keeper: 'rs:dalldav', shop: 'rs:shop/lletyaarcheryshop1', title: 'Lletya Archery Shop', item: 'rs:oak_shortbow', price: 130 },
    { keeper: 'rs:gethin', shop: 'rs:shop/lletyafoodshop1', title: 'Lletya Food Store', item: 'rs:lobster', price: 195 },
    { keeper: 'rs:eudav', shop: 'rs:shop/lletyageneralshop1', title: 'Lletya General Store', item: 'rs:knife', price: 7 },
    { keeper: 'rs:oronwen', shop: 'rs:shop/lletyaseamstressshop1', title: 'Lletya Seamstress', item: 'rs:red_dye', price: 6 },
    {
        keeper: 'rs:quartermaster',
        shop: 'rs:shop/regicide_general_shop',
        title: "Quartermaster's Stores",
        item: 'rs:iron_halberd',
        price: 364,
        asked: ['Yes please. What are you selling?'],
    },
    {
        keeper: 'rs:gabooty',
        shop: 'rs:shop/tai_bwo_wannai_cooperative',
        title: "Gabooty's Tai Bwo Wannai Cooperative.",
        item: 'rs:villager_hat',
        price: 240,
        currency: STICKS,
        option: 'Trade-Co-op',
    },
    {
        keeper: 'rs:tamayu:1168',
        shop: 'rs:shop/tbwt_tamayu_final_inventory',
        title: "Tamayu's Spear Stall",
        item: 'rs:iron_spear_kp',
        price: 91,
    },
    {
        keeper: 'rs:tiadeche:1164',
        shop: 'rs:shop/tbwt_tiadeche_final_inventory',
        title: "Tiadeche's Karambwan Stall",
        item: 'rs:raw_karambwan',
        price: 110,
    },
    {
        keeper: 'rs:tzhaar_mej_roh',
        shop: 'rs:shop/tzhaar_shop_rune',
        title: "TzHaar-Mej-Roh's Rune Store.",
        item: 'rs:death_rune',
        price: 270,
        currency: TOKKUL,
    },
    {
        keeper: 'rs:tzhaar_hur_lek',
        shop: 'rs:shop/tzhaar_shop_oreandgem',
        title: "TzHaar-Hur-Lek's Ore and Gem Store.",
        item: 'rs:uncut_sapphire',
        price: 37,
        currency: TOKKUL,
    },
    {
        keeper: 'rs:squire:3796',
        shop: 'rs:shop/pest_archery_store',
        title: 'Void Knight Archery Store',
        item: 'rs:rune_javelin',
        price: 400,
    },
    { keeper: 'rs:squire:3799', shop: 'rs:shop/pest_general_store', title: 'Void Knight General Store', item: 'rs:cake_tin', price: 13 },
    { keeper: 'rs:squire:3798', shop: 'rs:shop/pest_rune_store', title: 'Void Knight Magic Store', item: 'rs:chaos_rune', price: 90 },
];

visitShops('the south', 145, visits, ({ self, trade }) => {
    it('has Gabooty sell drinks by his other option', async () => {
        expect((await trade('rs:gabooty', 'Trade-Drinks')).screen).toContain("Gabooty's Tai Bwo Wannai Drinky Store.");
    });

    it('has the TzHaar pay in TokKul, and take neither coins nor TokKul for goods', async () => {
        self().inventory.clear();
        self().giveItem(gameId('rs:uncut_ruby'));
        self().giveItem({ itemId: gameId('rs:coins'), amount: 10_000 });
        await trade('rs:tzhaar_hur_lek');
        const lek = findShop('rs:shop/tzhaar_shop_oreandgem')!;
        const said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        const lines = () => said.mock.calls.map(([text]) => String(text));

        buyFromShop(self(), lek, lek.container.findIndex(gameId('rs:tin_ore')), gameId('rs:tin_ore'), 1);
        expect(lines()).toContain("You don't have enough TokKul.");
        expect(self().inventory.amount(gameId('rs:coins'))).toBe(10_000);

        const price = lek.getSellToShopPrice(findItem('rs:uncut_ruby')!);
        shopPurchaseValueHandler({ player: self(), itemDetails: findItem('rs:uncut_ruby')! } as ItemInteractionAction);
        expect(lines()).toContain(`Uncut ruby: shop will buy for ${price} TokKul.`);
        sellToShop(self(), lek, gameId('rs:uncut_ruby'), 1);
        expect(price).toBeGreaterThan(0);
        expect(self().inventory.amount(gameId(TOKKUL))).toBe(price);

        sellToShop(self(), lek, gameId(TOKKUL), 1);
        expect(lines()).toContain("You can't sell this item to a shop.");
        said.mockRestore();
    });
});
