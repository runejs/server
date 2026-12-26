import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { amountOptions, withItemAmount } from '@engine/world/actor/player/item-amount';
import { SidebarTab } from '@engine/world/actor/player/player';
import { objectIds } from '@engine/world/config/object-ids';
import { depositToBank } from './bank.plugin';

/** The box shows the pack itself: while it is open, the pack and what is worn are out of the side tabs (Lost City 377's bank_deposit_box). */
const TABS_AWAY = [SidebarTab.INVENTORY, SidebarTab.EQUIMENT];

export const openDepositBoxInterface: objectInteractionActionHandler = ({ player }) => {
    const { interfaceState, outgoingPackets } = player;
    interfaceState.openWidget(widgets.bank.depositBoxWidget.widgetId, { slot: 'screen' });
    // Straight to the client, past the player's own record of their tabs, which puts them back
    TABS_AWAY.forEach(tab => outgoingPackets.sendTabWidget(tab, null));
    outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.depositBoxWidget, player.inventory);

    void interfaceState.widgetClosed('screen').then(() => {
        TABS_AWAY.forEach(tab => player.setSidebarWidget(tab, player.sidebarWidget(tab)));
        outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
        outgoingPackets.sendUpdateAllWidgetItems(widgets.equipment, player.equipment);
    });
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
