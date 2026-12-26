import { findItem, findShop, widgets } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Shop } from '@engine/config/shop-config';
import type { Player } from '@engine/world/actor/player/player';
import { MAX_STACK } from '@engine/world/items/item';

/**
 * Trading with a shop as Lost City's shop.rs2 does it (the review's M10-M18): every unit priced at the stock as it
 * changes, buying stopped part-way with the reason, the shop's refusals when selling.
 */

const COINS = (): number => gameId('rs:coins');
/**
 * What the shop is paid in, and pays in.
 *
 * UNVERIFIED (MF-64): "You don't have enough TokKul." follows the recorded "You don't have enough trade sticks."; the other
 * words of both are recorded in OSRS. A recording of a purchase refused by the TzHaar would settle it.
 */
const currencyOf = (shop: Shop): number => gameId(shop.currency.item);

/** The shop the player has open, if its screen is still up. */
export const openShop = (player: Player): Shop | null => {
    const key = player.metadata.lastOpenedShopKey;
    if (!key || !player.interfaceState.findWidget(widgets.shop.widgetId)) {
        return null;
    }
    return findShop(key);
};

/** The item a note is of, or the item itself: a shop deals only in the real thing. */
export const unnoted = (item: ItemDetails): ItemDetails =>
    item.bankNoteId !== undefined && item.bankNoteId !== null ? (findItem(item.bankNoteId) ?? item) : item;

const takePayment = (player: Player, shop: Shop, amount: number): void => {
    const slot = player.inventory.findIndex(currencyOf(shop));
    const purse = player.inventory.items[slot];
    if (!purse) {
        return;
    }
    player.inventory.set(slot, purse.amount > amount ? { itemId: purse.itemId, amount: purse.amount - amount } : null);
};

const refresh = (player: Player): void => {
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.shopPlayerInventory, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

/**
 * Buys up to `amount` of the shop's slot, one unit at a time at the stock as it falls. It stops at the first unit that
 * cannot be had: 'You don't have enough coins.' (or what the shop deals in), 'The shop has run out of stock.' or 'You don't have enough
 * inventory space.' (a unit taking the player's last coins fits in the slot they leave). Units bought are kept. What a row gives along
 * comes with each unit, and wants its room too.
 */
export const buyFromShop = (player: Player, shop: Shop, slot: number, itemId: number, amount: number): void => {
    const listed = shop.container.items[slot];
    const item = findItem(itemId);
    if (!listed || listed.itemId !== itemId || !item) {
        return;
    }
    const inventory = player.inventory;
    const stock = listed.amount;
    const purse = inventory.amount(currencyOf(shop));
    const along = shop.originalStock[slot]?.with;
    let spent = 0;
    for (let unit = 0; unit < amount; unit++) {
        const price = shop.getBuyFromShopPrice(item, stock - unit);
        if (spent + price > purse) {
            player.sendMessage(`You don't have enough ${shop.currency.many}.`);
            break;
        }
        if (stock - unit <= 0) {
            player.sendMessage('The shop has run out of stock.');
            break;
        }
        const held = item.stackable ? inventory.amount(itemId) : 0;
        const wanted = (held > 0 ? 0 : 1) + (along ? 1 : 0);
        const room = inventory.getOpenSlotCount() + (spent + price === purse ? 1 : 0);
        if (room < wanted || held >= MAX_STACK) {
            player.sendMessage("You don't have enough inventory space.");
            break;
        }
        spent += price;
        takePayment(player, shop, price);
        inventory.add({ itemId, amount: 1 });
        if (along) {
            inventory.add({ itemId: gameId(along), amount: 1 });
        }
        shop.takeFromSlot(slot, 1);
    }
    refresh(player);
};

/**
 * Whether the shop will take the item, saying why not: coins, and its own currency, never ('You can't sell this item to a shop.'), nor
 * an untradeable item ('You can't sell this item.'), nor what a specialty shop does not deal in ('You can't sell
 * this item to this shop.'). Lost City's can_sell_obj. Its members-item refusal needs a free world, which there is
 * not; its Al Kharid silk refusal has no source (review shops N-list) and is left out.
 */
export const shopTakes = (player: Player, shop: Shop, item: ItemDetails): boolean => {
    const real = unnoted(item);
    if (real.gameId === COINS() || real.gameId === currencyOf(shop)) {
        player.sendMessage("You can't sell this item to a shop.");
        return false;
    }
    if (real.tradable === false) {
        player.sendMessage("You can't sell this item.");
        return false;
    }
    if (!shop.buysItem(real)) {
        player.sendMessage("You can't sell this item to this shop.");
        return false;
    }
    return true;
};

/**
 * Sells up to `amount` of an inventory item, priced unit by unit at the shop's stock as it rises; notes go into the
 * shop as the item. Refused with 'You don't have enough inventory space.' when the coins would have nowhere to go,
 * and 'The shop has run out of space.' when the shop has no slot for it.
 */
export const sellToShop = (player: Player, shop: Shop, itemId: number, amount: number): void => {
    const item = findItem(itemId);
    if (!item || !shopTakes(player, shop, item)) {
        return;
    }
    const inventory = player.inventory;
    const held = inventory.amount(itemId);
    const selling = Math.min(amount, held);
    if (selling < 1) {
        return;
    }
    if (!inventory.has(currencyOf(shop)) && !inventory.hasSpace() && item.stackable && held > selling) {
        player.sendMessage("You don't have enough inventory space.");
        return;
    }
    const real = unnoted(item);
    const shopSlot = shop.container.findIndex(real.gameId);
    if (shopSlot === -1 && !shop.container.hasSpace()) {
        player.sendMessage('The shop has run out of space.');
        return;
    }
    const stock = shop.container.amount(real.gameId);
    let earned = 0;
    for (let unit = 0; unit < selling; unit++) {
        earned += shop.getSellToShopPrice(real, stock + unit);
    }
    if (inventory.amount(currencyOf(shop)) + earned > MAX_STACK) {
        player.sendMessage("You don't have enough inventory space.");
        return;
    }
    let left = selling;
    for (const slot of inventory.findAll(itemId)) {
        const stack = inventory.items[slot]!;
        const taken = Math.min(stack.amount, left);
        inventory.set(slot, stack.amount > taken ? { itemId, amount: stack.amount - taken } : null);
        left -= taken;
        if (left === 0) {
            break;
        }
    }
    if (shopSlot === -1) {
        shop.container.set(shop.container.getFirstOpenSlot(), { itemId: real.gameId, amount: selling });
    } else {
        shop.container.set(shopSlot, { itemId: real.gameId, amount: stock + selling });
    }
    if (earned > 0) {
        inventory.add({ itemId: currencyOf(shop), amount: earned });
    }
    refresh(player);
};

const following = new WeakSet<object>();

/** Every shop's restocking, each tick of the world from the first login on. */
export const followShopStock = (
    world: { tickComplete: { subscribe: (next: () => void) => unknown }; currentTick: number },
    shops: () => Shop[],
): void => {
    if (following.has(world)) {
        return;
    }
    following.add(world);
    world.tickComplete.subscribe(() => {
        for (const shop of shops()) {
            shop.restock(world.currentTick);
        }
    });
};
