import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import { type ShopVisit, visitShops } from './util/shop-visits';

const ZOGRES = 'rs:zogre_flesh_eaters';

const visits: ShopVisit[] = [
    {
        keeper: 'rs:wistan',
        shop: 'rs:shop/death_generalshop',
        title: 'Burthorpe Supplies',
        item: 'rs:knife',
        price: 7,
        talk: { choices: ['Yes, please.'], hears: 'Your last shop before heading north into the mountains!', opens: true },
    },
    {
        keeper: 'rs:robe_store_owner',
        shop: 'rs:shop/magicguildshop2',
        title: 'Magic Guild Store',
        item: 'rs:mystic_hat',
        price: 15_000,
    },
    { keeper: 'rs:mage_of_zamorak', shop: 'rs:shop/darkruneshop_crap', title: 'Battle Runes.', item: 'rs:death_rune', price: 234 },
    { keeper: 'rs:mage_of_zamorak:2259', shop: 'rs:shop/darkruneshop_uber', title: 'Battle Runes.', item: 'rs:blood_rune', price: 400 },
    { keeper: 'rs:uglug_nar', shop: 'rs:shop/uglug_nar_shop', title: "~ Uglug's stuffsies ~", item: 'rs:cooked_chompy', price: 130 },
    {
        keeper: 'rs:fortunato',
        shop: 'rs:shop/wine_merchant',
        title: 'Wine Shop.',
        item: 'rs:bottle_of_wine',
        price: 500,
        talk: { choices: ['Not at the moment'], hears: 'Then move along, you filthy ragamuffin', opens: false },
    },
    {
        keeper: 'rs:arnold_lydspor',
        shop: 'rs:shop/swansong_arnold_shop',
        title: "Arnold's Eclectic Supplies.",
        item: 'rs:raw_monkfish',
        price: 241,
    },
    {
        keeper: 'rs:ali_morrisane',
        shop: 'rs:shop/feud_morrisanes',
        title: "Ali's Discount Wares.",
        item: 'rs:desert_shirt',
        price: 40,
        asked: ['Okay.'],
    },
];

visitShops('the towns', 146, visits, ({ trade, use }) => {
    it('has Uglug Nar keep his shop shut before Zogre Flesh Eaters, once the server has it', async () => {
        questMap[ZOGRES] = { id: ZOGRES } as Quest;
        try {
            const refused = await trade('rs:uglug_nar');
            expect(refused.talk).toContain("Me's not got no glug-glugs to sell");
            expect(refused.screen).not.toContain("~ Uglug's stuffsies ~");
        } finally {
            delete questMap[ZOGRES];
        }
    });

    it("opens Pelter's Veg Stall from the crate by Varrock's pillory", async () => {
        expect(await use({ id: 6839, x: 3226, y: 3413 }, 'Buy', { x: 3226, y: 3415 })).toContain("Pelter's Veg Stall");
    });
});
