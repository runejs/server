import { visitShops } from './util/shop-visits';

visitShops('the desert', 143, [
    {
        keeper: 'rs:kazemde',
        shop: 'rs:shop/generalshopnardah',
        title: 'Nardah General Store.',
        item: 'rs:cake_tin',
        price: 13,
        talk: { choices: ['Yes please. What are you selling?'], hears: 'Can I help you at all?', opens: true },
    },
    {
        keeper: 'rs:rokuh',
        shop: 'rs:shop/chociceshopnardah',
        title: "Rok's Chocs Box.",
        item: 'rs:choc_ice',
        price: 30,
        talk: { choices: ['How do you stop your icy snacks melting?'], hears: 'this special magic box of ice', opens: false },
    },
    { keeper: 'rs:seddu', shop: 'rs:shop/armourshopnardah', title: "Seddu's Adventurer's Store.", item: 'rs:steel_kiteshield', price: 807 },
    {
        keeper: 'rs:market_seller',
        shop: 'rs:shop/pollnivneach_generalstore',
        title: 'Pollnivneach general store.',
        item: 'rs:desert_shirt',
        price: 40,
    },
    {
        keeper: 'rs:ali_the_barman',
        shop: 'rs:shop/feud_alispub',
        title: 'The Asp & Snake Bar.',
        item: 'rs:whisky',
        price: 5,
        asked: ["What's going on in town?", "Yes, I'd like to talk about something else.", "Yes, I'd like a drink please."],
    },
    { keeper: 'rs:bandit_shopkeeper', shop: 'rs:shop/dt_bandit_shop', title: 'Bandit Bargains', item: 'rs:knife', price: 6 },
    { keeper: 'rs:bartender:1921', shop: 'rs:shop/fd_bandit_bar', title: 'The Big Heist Lodge', item: 'rs:bandit_s_brew', price: 650 },
    {
        keeper: 'rs:linen_worker',
        shop: 'rs:shop/sophanem_cloth_store',
        title: "Raetul and Co's Cloth Store",
        item: 'rs:linen',
        price: 30,
        asked: ['What do you have for sale?'],
    },
]);
