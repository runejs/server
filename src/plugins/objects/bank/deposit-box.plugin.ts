import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { amountOptions, withItemAmount } from '@engine/world/actor/player/item-amount';
import { objectIds } from '@engine/world/config/object-ids';
import { depositToBank } from './bank.plugin';

export const openDepositBoxInterface: objectInteractionActionHandler = ({ player }) => {
    player.interfaceState.openWidget(widgets.bank.depositBoxWidget.widgetId, {
        slot: 'screen',
        multi: true,
    });
    player.interfaceState.openWidget(widgets.disabledTab, {
        slot: 'tabarea',
        multi: true,
    });

    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.depositBoxWidget, player.inventory);
};

export const depositItem: itemInteractionActionHandler = details =>
    withItemAmount(details.player, details.option, amount => {
        const { player } = details;
        // Check if player might be spawning widget clientside
        if (player.interfaceState.findWidget(widgets.bank.depositBoxWidget.widgetId)) {
            depositToBank(details, amount);
            player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
            player.outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.depositBoxWidget, player.inventory);
        }
    });

export default {
    pluginId: 'rs:bank_deposit_box',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: objectIds.depositBox,
            options: ['deposit'],
            walkTo: true,
            handler: openDepositBoxInterface,
        },
        {
            type: 'item_interaction',
            widgets: widgets.bank.depositBoxWidget,
            options: amountOptions('deposit'),
            handler: depositItem,
        },
    ],
};
