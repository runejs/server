import { findShop } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import { type ShopVisit, visitShops } from './util/shop-visits';

const CABIN_FEVER = 'rs:cabin_fever';
const MORTTON = 'rs:shades_of_mortton';
/** Razmire has been cured for good, and has had his shades slain. */
const HELPED = { quest: MORTTON, metadata: { curedForGood: { razmire: true } } };

const visits: ShopVisit[] = [
    // As a player sees him once Ghosts Ahoy has brought him to the docks
    { keeper: 'rs:ak_haranu', shop: 'rs:shop/ahoy_akharanu_shop', title: "Akharanu's Exotic Shop", item: 'rs:bolt_rack', price: 50 },
    { keeper: 'rs:aurel', shop: 'rs:shop/burgh_general_store', title: "Aurel's Supplies", item: 'rs:bronze_axe', price: 20 },
    {
        keeper: 'rs:razmire_keelgan',
        shop: 'rs:shop/razmiregeneralstore',
        title: 'Razmire General Store.',
        item: 'rs:olive_oil_3',
        price: 26,
        option: 'Trade-General-Store',
        after: HELPED,
    },
    {
        keeper: 'rs:razmire_keelgan',
        shop: 'rs:shop/razmirebuildingstore',
        title: 'Razmire Builders Merchants.',
        item: 'rs:swamp_paste',
        price: 31,
        option: 'Trade-Builders-Store',
        after: HELPED,
    },
    { keeper: 'rs:mike', shop: 'rs:shop/mikeshop', title: "Dodgy Mike's Second Hand Clothing.", item: 'rs:pirate_boots', price: 350 },
    { keeper: 'rs:joe:3163', shop: 'rs:shop/joeshop', title: "Harpoon Joe's House of 'Rum'.", item: 'rs:stew', price: 20 },
    { keeper: 'rs:smith', shop: 'rs:shop/smithsshop', title: "Smithing Smith's Shop.", item: 'rs:steel_scimitar', price: 400 },
    { keeper: 'rs:charley', shop: 'rs:shop/charleyshop', title: "Two Feet Charley's Fish Shop.", item: 'rs:raw_lobster', price: 150 },
];

visitShops('Morytania and the pirates', 144, visits, ({ self, trade }) => {
    it("has The Other Inn sell from Harpoon Joe's stock, under its own name", async () => {
        const joes = findShop('rs:shop/joeshop')!;
        const before = joes.container.amount(gameId('rs:beer'));
        const { screen } = await trade('rs:mama');
        expect(screen).toContain('The Other Inn.');
        expect(screen).not.toContain("Harpoon Joe's House of 'Rum'.");
        expect(self().metadata.lastOpenedShopKey).toBe('rs:shop/joeshop');
        expect(joes.container.amount(gameId('rs:beer'))).toBe(before);
    });

    it('has Razmire keep both his shops shut before he has been helped, and say so', async () => {
        const quest = self().getQuest(MORTTON);
        const helped = { ...quest };
        Object.assign(quest, { progress: 0, complete: false });
        for (const option of ['Trade-General-Store', 'Trade-Builders-Store']) {
            const { screen, talk } = await trade('rs:razmire_keelgan', option);
            expect(screen).toEqual([]);
            expect(talk).toContain('all of my stock is packed away right now');
        }
        Object.assign(quest, helped);
    });

    it('has the ghost shopkeeper make sense to a wearer of the ghostspeak amulet alone', async () => {
        const deaf = await trade('rs:ghost_shopkeeper');
        expect(deaf.talk).toContain('Woooo wooo wooooo woooo');
        expect(deaf.talk).toContain('You cannot understand the ghost.');
        expect(deaf.screen).not.toContain('Port Phasmatys General Store');
        self().equipment.set(equipmentIndex('neck'), { itemId: gameId('rs:ghostspeak_amulet'), amount: 1 });
        expect((await trade('rs:ghost_shopkeeper')).screen).toContain('Port Phasmatys General Store');
        self().equipment.set(equipmentIndex('neck'), null);
    });

    it("has the pirates talk slang to a player without a Book o' Piracy, once the server has Cabin Fever", async () => {
        questMap[CABIN_FEVER] = { id: CABIN_FEVER } as Quest;
        try {
            self().inventory.clear();
            const slang = await trade('rs:charley');
            expect(slang.talk).toContain("Be ye wantin' te go on account with our gang o' fillibusters?");
            expect(slang.screen).not.toContain("Two Feet Charley's Fish Shop.");
            self().giveItem(gameId('rs:book_o_piracy'));
            expect((await trade('rs:charley')).screen).toContain("Two Feet Charley's Fish Shop.");
        } finally {
            delete questMap[CABIN_FEVER];
        }
    });
});
