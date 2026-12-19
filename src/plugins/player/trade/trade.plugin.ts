import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInteractionActionHandler } from '@engine/action/pipe/player-interaction.action';
import { type Player, registerPlayerOption } from '@engine/world/actor/player/player';
import { take } from 'rxjs';
import { accept, offer, requestTrade, takeBack, tradeEndsWithDeath, tradeScreens } from './trade';
import { MAX_STACK } from './trade-offer';

/** How many an option moves: 1, 5, 10, all, or as many as the player types (null). */
const AMOUNTS: Record<string, number | null> = { '1': 1, '5': 5, '10': 10, all: MAX_STACK, x: null };

/** The amount an "Offer N" or "Remove N" option means, asking the player for it on X. */
const withAmount = (player: Player, option: string, then: (amount: number) => void): void => {
    const amount = AMOUNTS[option.slice(option.lastIndexOf('-') + 1)];
    if (amount === undefined) {
        return;
    }
    if (amount !== null) {
        then(amount);
        return;
    }
    player.numericInputEvent.pipe(take(1)).subscribe(typed => {
        if (typed > 0) {
            then(typed);
        }
    });
    player.outgoingPackets.showNumberInputDialogue();
};

const tradeWith: playerInteractionActionHandler = ({ player, otherPlayer }) => requestTrade(player, otherPlayer);

const offered: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) =>
    withAmount(player, option, amount => offer(player, itemSlot, itemId, amount));

const removed: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) =>
    withAmount(player, option, amount => takeBack(player, itemSlot, itemId, amount));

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
            options: ['offer-1', 'offer-5', 'offer-10', 'offer-all', 'offer-x'],
            handler: offered,
        },
        {
            type: 'item_interaction',
            widgets: { widgetId: screens.offerScreen.widgetId, containerId: screens.offerScreen.yourOffer },
            options: ['remove-1', 'remove-5', 'remove-10', 'remove-all', 'remove-x'],
            handler: removed,
        },
        { type: 'button', widgetId: screens.offerScreen.widgetId, buttonIds: [screens.offerScreen.accept], handler: acceptOffer },
        { type: 'button', widgetId: screens.confirmScreen.widgetId, buttonIds: [screens.confirmScreen.accept], handler: acceptConfirm },
        { type: 'player_death', handler: died },
    ],
};
