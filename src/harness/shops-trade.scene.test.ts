import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { findItem, findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Shop } from '@engine/config/shop-config';
import { handler as buyHandler } from '@plugins/items/shopping/buy-from-shop.plugin';
import { shopPurchaseValueHandler, shopSellValueHandler } from '@plugins/items/shopping/item-value.plugin';
import { handler as sellHandler } from '@plugins/items/shopping/sell-to-shop.plugin';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Trading with shops as the 2006 game did (Lost City's shop.rs2; the OSRS wiki's worked example at Bob's, steel axe
 * 200 coins at its base 3, 1000/600/20): every unit priced at the stock as it changes, buying stopped part-way with
 * the reason, the shop's refusals, and stock creeping back. The harness client cannot click a shop's stock, so the
 * trades are made as its buttons make them, with the shop open on the player's screen.
 */
describe('trading with a shop', () => {
    let scene: Scene;
    let time: Lockstep;
    let bob: Shop;
    let general: Shop;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === gameId(key))
            .reduce((sum, item) => sum + (item?.amount ?? 0), 0);
    const stockOf = (shop: Shop, key: string) => shop.container.amount(gameId(key));
    const slotOf = (shop: Shop, key: string) => shop.container.findIndex(gameId(key));
    let messages: jest.SpyInstance;
    const said = () => messages.mock.calls.map(([text]) => String(text));

    const give = (items: [string, number][]) => {
        self().inventory.clear();
        for (const [key, amount] of items) {
            if (findItem(key)!.stackable) {
                self().giveItem({ itemId: gameId(key), amount });
            } else {
                for (let each = 0; each < amount; each++) {
                    self().giveItem(gameId(key));
                }
            }
        }
    };

    const visit = async (shop: Shop) => {
        self().interfaceState.closeAllSlots();
        shop.open(self());
        await time.advance(1);
        messages.mockClear();
    };

    /** A Buy-n on the shop's slot, as the stock's buttons send it. */
    const buyFromShop = (_player: unknown, shop: Shop, slot: number, itemId: number, amount: number) =>
        buyHandler({
            player: self(),
            itemId,
            itemSlot: slot,
            widgetId: 300,
            containerId: 75,
            option: `buy-${amount}`,
        } as unknown as ItemInteractionAction);
    /** A Sell-n on the player's first slot holding the item, as the side inventory's buttons send it. */
    const sellToShop = (_player: unknown, _shop: Shop, itemId: number, amount: number) =>
        sellHandler({
            player: self(),
            itemId,
            itemSlot: self().inventory.findIndex(itemId),
            widgetId: 301,
            containerId: 0,
            option: `sell-${amount}`,
            itemDetails: findItem(itemId)!,
        } as unknown as ItemInteractionAction);

    const value = (handler: typeof shopSellValueHandler, details: Partial<ItemInteractionAction>) =>
        handler({ player: self(), ...details } as ItemInteractionAction);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ time } = await scene.begin());
        await time.advance(2);
        bob = findShop('rs:lumbridge_bobs_axes')!;
        general = findShop('rs:lumbridge_general_store')!;
        messages = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        messages.mockRestore();
        await scene.destroy();
    });

    it("prices each unit at the stock as it falls, and stops when Bob's steel axes run out", async () => {
        bob.resetShopStock();
        give([['rs:coins', 1000]]);
        await visit(bob);
        value(shopSellValueHandler, { itemId: gameId('rs:steel_axe'), itemSlot: slotOf(bob, 'rs:steel_axe') });
        expect(said()).toContain('Steel axe: currently costs 200 coins.');
        // Buy 5 of the 3: 200 at 3 in stock, 204 at 2, 208 at 1, then none left
        buyFromShop(self(), bob, slotOf(bob, 'rs:steel_axe'), gameId('rs:steel_axe'), 5);
        expect(count('rs:steel_axe')).toBe(3);
        expect(count('rs:coins')).toBe(1000 - 200 - 204 - 208);
        expect(said()).toContain('The shop has run out of stock.');
        // A base item stays listed at none
        expect(slotOf(bob, 'rs:steel_axe')).toBeGreaterThanOrEqual(0);
        expect(stockOf(bob, 'rs:steel_axe')).toBe(0);
    });

    it('pays for each unit sold at the stock as it rises, and quotes that price on Value', async () => {
        const coins = count('rs:coins');
        value(shopPurchaseValueHandler, { itemDetails: findItem('rs:steel_axe')! });
        // 600 + 3 short of base × 20 = 660 thousandths of 200
        expect(said()).toContain('Steel axe: shop will buy for 132 coins.');
        sellToShop(self(), bob, gameId('rs:steel_axe'), 10);
        expect(count('rs:steel_axe')).toBe(0);
        expect(count('rs:coins')).toBe(coins + 132 + 128 + 124);
        expect(stockOf(bob, 'rs:steel_axe')).toBe(3);
    });

    it('stops a purchase short of coins, and a sale of coins or of what the shop does not deal in', async () => {
        give([
            ['rs:coins', 150],
            ['rs:logs', 1],
        ]);
        await visit(bob);
        buyFromShop(self(), bob, slotOf(bob, 'rs:steel_axe'), gameId('rs:steel_axe'), 1);
        expect(said()).toContain("You don't have enough coins.");
        expect(count('rs:coins')).toBe(150);
        value(shopPurchaseValueHandler, { itemDetails: findItem('rs:coins')! });
        expect(said()).toContain("You can't sell this item to a shop.");
        sellToShop(self(), bob, gameId('rs:logs'), 1);
        expect(said()).toContain("You can't sell this item to this shop.");
        expect(count('rs:logs')).toBe(1);
    });

    it('stops a purchase when the inventory is full', async () => {
        give([
            ['rs:coins', 1000],
            ['rs:logs', 27],
        ]);
        await visit(bob);
        buyFromShop(self(), bob, slotOf(bob, 'rs:bronze_axe'), gameId('rs:bronze_axe'), 1);
        expect(said()).toContain("You don't have enough inventory space.");
        expect(count('rs:bronze_axe')).toBe(0);
    });

    it('restocks a base item a unit at a time, and lets a sold item go a unit a minute', async () => {
        general.resetShopStock();
        give([
            ['rs:coins', 100],
            ['rs:logs', 1],
        ]);
        await visit(general);
        buyFromShop(self(), general, slotOf(general, 'rs:pot'), gameId('rs:pot'), 1);
        expect(stockOf(general, 'rs:pot')).toBe(4);
        sellToShop(self(), general, gameId('rs:logs'), 1);
        expect(stockOf(general, 'rs:logs')).toBe(1);
        // Pots come back every 10 ticks
        for (let tick = 0; tick < 12 && stockOf(general, 'rs:pot') < 5; tick++) {
            await time.advance(1);
        }
        expect(stockOf(general, 'rs:pot')).toBe(5);
        // The logs leave the store at the next minute (100 ticks), and their slot with them
        for (let tick = 0; tick < 102 && slotOf(general, 'rs:logs') >= 0; tick++) {
            await time.advance(1);
        }
        expect(slotOf(general, 'rs:logs')).toBe(-1);
    });
});
