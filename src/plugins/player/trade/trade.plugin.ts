import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInteractionActionHandler } from '@engine/action/pipe/player-interaction.action';
import { amountOptions, withItemAmount } from '@engine/world/actor/player/item-amount';
import { registerPlayerOption } from '@engine/world/actor/player/player';
import { accept, offer, requestTrade, takeBack, tradeEndsWithDeath, tradeScreens } from './trade';

const tradeWith: playerInteractionActionHandler = ({ player, otherPlayer }) => requestTrade(player, otherPlayer);

const offered: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) =>
    withItemAmount(player, option, amount => offer(player, itemSlot, itemId, amount));

const removed: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) =>
    withItemAmount(player, option, amount => takeBack(player, itemSlot, itemId, amount));

const acceptOffer: buttonActionHandler = ({ player }) => accept(player, 'offer');
const acceptConfirm: buttonActionHandler = ({ player }) => accept(player, 'confirm');
const died: playerDeathActionHandler = ({ player }) => tradeEndsWithDeath(player);

// Option 4: the one the client also sends for "Accept trade" on a trade request in the chatbox
registerPlayerOption({ option: 'Trade with', index: 3, placement: 'BOTTOM' });

const screens = tradeScreens();

export default {
    pluginId: 'rs:player_trade',
    hooks: [
        { type: 'player_interaction', options: 'trade with', walkTo: true, handler: tradeWith },
        {
            type: 'item_interaction',
            widgets: screens.sidePanel,
            options: amountOptions('offer'),
            handler: offered,
        },
        {
            type: 'item_interaction',
            widgets: { widgetId: screens.offerScreen.widgetId, containerId: screens.offerScreen.yourOffer },
            options: amountOptions('remove'),
            handler: removed,
        },
        { type: 'button', widgetId: screens.offerScreen.widgetId, buttonIds: [screens.offerScreen.accept], handler: acceptOffer },
        { type: 'button', widgetId: screens.confirmScreen.widgetId, buttonIds: [screens.confirmScreen.accept], handler: acceptConfirm },
        { type: 'player_death', handler: died },
    ],
};
