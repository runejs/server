import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { openShop, shopTakes, unnoted } from './shop-trade';

/**
 * Value on the shop's side: what one costs at the stock now, in the shop's currency.
 * UNVERIFIED (MF-11): 'coins', and '1 coin', are OSRS's, recorded; Lost City 377 has 'gp'. A 2005-07 video of a shop would
 * settle it. 'TokKul' and 'trade sticks' are recorded too (MF-64).
 */
export const shopSellValueHandler: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const shop = openShop(player);
    const listed = shop?.container.items[itemSlot];
    const item = findItem(itemId);
    if (!shop || !listed || listed.itemId !== itemId || !item) {
        return;
    }
    player.sendMessage(`${item.name}: currently costs ${shop.inWords(shop.getBuyFromShopPrice(item))}.`);
};

/** Value on the inventory side: what the shop would pay for one now, or why it will not take it (review shops M7). */
export const shopPurchaseValueHandler: itemInteractionActionHandler = ({ player, itemDetails }) => {
    const shop = openShop(player);
    if (!shop || !shopTakes(player, shop, itemDetails)) {
        return;
    }
    const real = unnoted(itemDetails);
    player.sendMessage(`${real.name}: shop will buy for ${shop.inWords(shop.getSellToShopPrice(real))}.`);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:shop_item_value',
    hooks: [
        { type: 'item_interaction', widgets: widgets.shop, options: 'value', handler: shopSellValueHandler, cancelOtherActions: false },
        {
            type: 'item_interaction',
            widgets: widgets.shopPlayerInventory,
            options: 'value',
            handler: shopPurchaseValueHandler,
            cancelOtherActions: false,
        },
    ],
};

export default plugin;
