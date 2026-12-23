import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { shopMap, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { buyFromShop, followShopStock, openShop } from './shop-trade';

const BUY: Record<string, number> = { 'buy-1': 1, 'buy-5': 5, 'buy-10': 10 };

export const handler: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) => {
    const shop = openShop(player);
    if (shop && BUY[option]) {
        buyFromShop(player, shop, itemSlot, itemId, BUY[option]);
    }
};

/** Shops restock from the first login on. */
const startRestocking: playerInitActionHandler = () => {
    followShopStock(activeWorld, () => Object.values(shopMap));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:shop_buy',
    hooks: [
        { type: 'item_interaction', widgets: widgets.shop, options: Object.keys(BUY), handler, cancelOtherActions: false },
        { type: 'player_init', handler: startRestocking },
    ],
};

export default plugin;
