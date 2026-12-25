import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { staysWithPlayer } from '../item-rules';
import { openShop, sellToShop } from './shop-trade';

const SELL: Record<string, number> = { 'sell-1': 1, 'sell-5': 5, 'sell-10': 10 };

export const handler: itemInteractionActionHandler = ({ player, itemId, option }) => {
    const shop = openShop(player);
    if (shop && SELL[option] && !staysWithPlayer(player, itemId)) {
        sellToShop(player, shop, itemId, SELL[option]);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:shop_sell',
    hooks: [
        { type: 'item_interaction', widgets: widgets.shopPlayerInventory, options: Object.keys(SELL), handler, cancelOtherActions: false },
    ],
};

export default plugin;
