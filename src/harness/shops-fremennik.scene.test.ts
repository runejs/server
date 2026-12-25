import { findQuest } from '@engine/config/config-handler';
import type { PlayerQuest } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import { type ShopVisit, visitShops } from './util/shop-visits';

const QUEST = 'rs:the_fremennik_trials';

const visits: ShopVisit[] = [
    { keeper: 'rs:fish_monger', shop: 'rs:shop/viking_fishmonger', title: 'Fremennik Fish Monger', item: 'rs:lobster_pot', price: 26 },
    { keeper: 'rs:fur_trader:1316', shop: 'rs:shop/viking_furshop', title: 'Fremennik Fur Trader', item: 'rs:grey_wolf_fur', price: 60 },
    { keeper: 'rs:thora_the_barkeep', shop: 'rs:shop/viking_bar', title: 'Rellekka Longhall Bar', item: 'rs:keg_of_beer:3801', price: 325 },
    { keeper: 'rs:sigmund_the_merchant', shop: 'rs:shop/viking_general_store', title: 'Sigmund the Merchant', item: 'rs:rope', price: 23 },
    {
        keeper: 'rs:skulgrimen',
        shop: 'rs:shop/viking_weapons_shop',
        title: "Skulgrimen's Battle Gear",
        item: 'rs:archer_helm',
        price: 78_000,
    },
    { keeper: 'rs:yrsa', shop: 'rs:shop/viking_clothes_shop', title: "Yrsa's Accoutrements", item: 'rs:fremennik_cloak', price: 325 },
    { keeper: 'rs:jossik', shop: 'rs:shop/lighthouseshop', title: 'The Lighthouse Store', item: 'rs:rope', price: 19 },
    { keeper: 'rs:fishmonger', shop: 'rs:shop/etc_fishmonger', title: 'Etceteria Fish', item: 'rs:lobster_pot', price: 26 },
    { keeper: 'rs:greengrocer', shop: 'rs:shop/etc_greengrocer', title: 'Island Greengrocer', item: 'rs:garlic', price: 3 },
    { keeper: 'rs:fishmonger:1393', shop: 'rs:shop/misc_fishmonger', title: 'Island Fishmonger', item: 'rs:lobster_pot', price: 26 },
    { keeper: 'rs:greengrocer:1394', shop: 'rs:shop/misc_greengrocer', title: 'Greengrocer of Miscellania', item: 'rs:garlic', price: 3 },
    {
        keeper: 'rs:halla:3921',
        shop: 'rs:shop/royal_clotheshop',
        title: 'Miscellanian Clothes Shop',
        item: 'rs:fremennik_robe',
        price: 500,
        talk: {
            choices: ["I'd like to look at what you have for sale."],
            hears: "Welcome to Miscellania's first clothing store!",
            opens: true,
        },
    },
    { keeper: 'rs:finn', shop: 'rs:shop/royal_generalstore', title: 'Miscellanian General Store', item: 'rs:cake_tin', price: 13 },
    { keeper: 'rs:osvald', shop: 'rs:shop/royal_foodshop', title: 'Miscellanian Food Shop', item: 'rs:bread', price: 12 },
    {
        keeper: 'rs:runa',
        shop: 'rs:shop/royal_bar',
        title: 'The Esoterican Arms',
        item: 'rs:cider',
        price: 2,
        talk: { choices: ["What's it like living down here?"], hears: 'Business is booming!', opens: false },
    },
    {
        keeper: 'rs:baba_yaga',
        shop: 'rs:shop/lunar_magic_shop',
        title: "Baba Yaga's Magic Shop.",
        item: 'rs:battlestaff',
        price: 7000,
        talk: { choices: ["It's a very interesting house you have here."], hears: 'Berty the Chicken leg house?', opens: false },
    },
    {
        keeper: 'rs:melana_moonlander',
        shop: 'rs:shop/lunar_general_store',
        title: 'Moon Clan General Store.',
        item: 'rs:cake_tin',
        price: 10,
    },
    {
        keeper: 'rs:rimae_sirsalis',
        shop: 'rs:shop/lunar_clothes_shop',
        title: 'Moon Clan Fine Clothes.',
        item: 'rs:moonclan_cape',
        price: 200,
    },
];

visitShops('the Fremennik lands', 142, visits, ({ self, trade }) => {
    it("has Rellekka's keepers sell to Fremenniks alone, once the server has The Fremennik Trials", async () => {
        expect(findQuest(QUEST)).toBeNull();
        questMap[QUEST] = { id: QUEST } as Quest;
        try {
            for (const [keeper, refusal, title] of [
                ['rs:fish_monger', 'Only Fremenniks may purchase fish here.', 'Fremennik Fish Monger'],
                ['rs:yrsa', 'Only Fremenniks may buy clothes here.', "Yrsa's Accoutrements"],
            ]) {
                self().quests = self().quests.filter(({ questId }) => questId !== QUEST);
                const refused = await trade(keeper);
                expect(refused.messages).toContain(refusal);
                expect(refused.screen).not.toContain(title);
                self().quests.push({ questId: QUEST, progress: 'complete', complete: true } as unknown as PlayerQuest);
                expect((await trade(keeper)).screen).toContain(title);
            }
        } finally {
            self().quests = self().quests.filter(({ questId }) => questId !== QUEST);
            delete questMap[QUEST];
        }
    });
});
