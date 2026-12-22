import { type ShopVisit, visitShops } from './util/shop-visits';

const visits: ShopVisit[] = [
    {
        keeper: 'rs:lumbridge_shop_keeper',
        shop: 'rs:shop/generalshop1',
        title: 'Lumbridge General Store',
        item: 'rs:newcomer_map',
        price: 1,
        talk: { choices: ['Yes please. What are you selling?'], hears: 'Can I help you at all?', opens: true },
    },
    { keeper: 'rs:shop_keeper:522', shop: 'rs:shop/generalshop2', title: 'Varrock General Store', item: 'rs:security_book', price: 2 },
    { keeper: 'rs:lowe', shop: 'rs:shop/archeryshop', title: "Lowe's Archery Emporium", item: 'rs:adamant_arrow', price: 80 },
    { keeper: 'rs:aubury', shop: 'rs:auburys_rune_shop', title: "Aubury's Rune Shop.", item: 'rs:chaos_rune', price: 90 },
    { keeper: 'rs:fidelio', shop: 'rs:shop/werewolfgeneralstore', title: 'General Store', item: 'rs:knife', price: 12 },
    { keeper: 'rs:sarah', shop: 'rs:shop/farming_shop_1', title: "Sarah's Farming shop.", item: 'rs:bucket', price: 2 },
    {
        keeper: 'rs:shop_keeper:555',
        shop: 'rs:shop/khazardshop',
        title: 'Khazard General Store',
        item: 'rs:swamp_paste',
        price: 42,
        talk: { choices: ['Yes please. What are you selling?'], hears: 'Take a look.', opens: true },
    },
];

visitShops('the towns, as 2006 had them', 148, visits);
