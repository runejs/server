import { visitShops } from './util/shop-visits';

visitShops('Keldagrim', 141, [
    { keeper: 'rs:vigr', shop: 'rs:shop/keldagrim_warhammer_shop', title: "Vigr's Warhammers", item: 'rs:steel_warhammer', price: 832 },
    {
        keeper: 'rs:santiri',
        shop: 'rs:shop/keldagrim_quality_weapons_shop',
        title: 'Quality Weapons Shop',
        item: 'rs:rune_longsword',
        price: 41_600,
    },
    {
        keeper: 'rs:saro',
        shop: 'rs:shop/keldagrim_quality_armour_shop',
        title: 'Quality Armour Shop',
        item: 'rs:steel_chainbody',
        price: 975,
    },
    { keeper: 'rs:gunslik', shop: 'rs:shop/keldagrim_general_shop', title: "Gunslik's Assorted Items", item: 'rs:rope', price: 23 },
    { keeper: 'rs:tati', shop: 'rs:shop/keldagrim_pickaxe_shop', title: 'Pickaxe-Is-Mine', item: 'rs:rune_pickaxe', price: 41_600 },
    { keeper: 'rs:agmundi', shop: 'rs:shop/keldagrim_clothes_shop', title: 'Agmundi Quality Clothes', item: 'rs:skirt:5050', price: 715 },
    { keeper: 'rs:vermundi', shop: 'rs:shop/keldagrim_clothes_stall', title: "Vermundi's Clothes Stall", item: 'rs:silk', price: 39 },
    { keeper: 'rs:randivor', shop: 'rs:shop/keldagrim_bread_stall', title: "Keldagrim's Best Bread", item: 'rs:bread', price: 18 },
    { keeper: 'rs:nolar', shop: 'rs:shop/keldagrim_crafting_stall', title: 'Carefree Crafting Stall', item: 'rs:ring_mould', price: 7 },
    { keeper: 'rs:hervi', shop: 'rs:shop/keldagrim_gem_stall', title: 'Green Gemstone Gems', item: 'rs:sapphire', price: 375 },
    { keeper: 'rs:gulldamar', shop: 'rs:shop/keldagrim_silver_stall', title: 'Silver Cog Silver Stall', item: 'rs:silver_bar', price: 225 },
    {
        keeper: 'rs:stonemason',
        shop: 'rs:shop/keldagrim_stonemason',
        title: 'Keldagrim Stonemason',
        item: 'rs:marble_block',
        price: 325_000,
    },
    {
        keeper: 'rs:hirko',
        shop: 'rs:shop/keldagrim_crossbow_shop',
        title: 'Crossbow Shop',
        item: 'rs:oak_stock',
        price: 81,
        talk: {
            choices: ['How do I make one for myself?', 'What about magic logs?'],
            hears: 'Take care, straight shooting.',
            opens: false,
        },
    },
]);
