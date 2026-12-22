import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import { type ShopVisit, visitShops } from './util/shop-visits';

const LOST_TRIBE = 'rs:the_lost_tribe';

const visits: ShopVisit[] = [
    {
        keeper: 'rs:anton',
        shop: 'rs:shop/warguild_armour_shop',
        title: 'Warrior Guild Armoury',
        item: 'rs:steel_battleaxe',
        price: 780,
        talk: { choices: [], hears: 'specially imported from the finest smiths', opens: true },
    },
    { keeper: 'rs:lidio', shop: 'rs:shop/warguild_food_shop', title: 'Warrior Guild Food Shop', item: 'rs:bass', price: 144 },
    {
        keeper: 'rs:lilly',
        shop: 'rs:shop/warguild_potion_shop',
        title: 'Warrior Guild Potion Shop',
        item: 'rs:defence_potion_3',
        price: 144,
        talk: { choices: ['Bye!'], hears: 'Have fun and come back soon!', opens: false },
    },
    {
        keeper: 'rs:garden_supplier',
        shop: 'rs:shop/poh_garden_centre',
        title: 'Garden Centre',
        item: 'rs:thorny_hedge:8437',
        price: 5000,
        talk: { choices: ['What are these plants for?', 'Yes please!'], hears: 'So do you want to look at my stock?', opens: true },
    },
    {
        keeper: 'rs:hura',
        shop: 'rs:shop/xbows_shop_mine',
        title: 'Crossbow Shop',
        item: 'rs:willow_stock',
        price: 190,
        talk: { choices: ['What about ammo?'], hears: 'Find Hirko in Keldagrim', opens: false },
    },
    { keeper: 'rs:holoy', shop: 'rs:shop/xbows_shop_white_wolf', title: 'Crossbow Shop', item: 'rs:willow_stock', price: 190 },
    {
        keeper: 'rs:nardok',
        shop: 'rs:shop/dorgesh_bone_weapons',
        title: "Nardok's Bone Weapons",
        item: 'rs:bone_club',
        price: 600,
        talk: {
            choices: ['What have you got?', 'What is this special technique?', 'I might be.'],
            hears: 'Special aiming technique.',
            opens: true,
        },
    },
    {
        keeper: 'rs:ezekial_lovecraft',
        shop: 'rs:shop/witchaven_tackle',
        title: "Lovecraft's Tackle",
        item: 'rs:lobster_pot',
        price: 20,
        option: 'Shop',
        talk: {
            choices: ['You know, you sound just like the mayor?', 'Can I buy some fishing supplies please?'],
            hears: 'The resemblance is uncanny.',
            opens: true,
        },
    },
];

visitShops('the later shopkeepers', 147, visits, ({ trade }) => {
    it('has Nardok sell nothing to a surface-dweller before The Lost Tribe, once the server has it', async () => {
        questMap[LOST_TRIBE] = { id: LOST_TRIBE } as Quest;
        try {
            const refused = await trade('rs:nardok');
            expect(refused.talk).toContain("You ain't getting nuthin' off me, surface-dweller!");
            expect(refused.screen).not.toContain("Nardok's Bone Weapons");
        } finally {
            delete questMap[LOST_TRIBE];
        }
    });
});
