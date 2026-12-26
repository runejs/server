import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { ItemContainer } from '@engine/world/items/item-container';
import { takeItems } from '@plugins/travel/fare';

/**
 * The Ranging Guild's Ticket Merchants: goods for the competition's tickets, each lot at one price, however many it holds. The
 * lots and prices are Jagex's (manual, article 1983, 2 November 2006); Lost City 289's ticket_merchant.rs2 and the OSRS wiki
 * have them too, but for the coif, at a hundred with both. The refusals are Lost City's. The 435's window (278) lists them with Value and Buy, where the older one
 * had a button for each.
 */
const EXCHANGE = { widgetId: 278, containerId: 89 };
const SLOTS = 32;
const TICKET = 'rs:archery_ticket';

const LOTS: { item: string; amount: number; tickets: number }[] = [
    { item: 'rs:barb_bolttips', amount: 30, tickets: 140 },
    { item: 'rs:studded_body', amount: 1, tickets: 150 },
    { item: 'rs:rune_arrow', amount: 50, tickets: 2000 },
    { item: 'rs:coif', amount: 1, tickets: 50 },
    { item: 'rs:green_d_hide_body', amount: 1, tickets: 2400 },
    { item: 'rs:adamant_javelin', amount: 20, tickets: 2000 },
];

const trade = ({ player }: NpcInteractionAction): void => {
    const lots = new ItemContainer(SLOTS);
    LOTS.forEach(({ item, amount }, slot) => lots.set(slot, { itemId: gameId(item), amount }, false));
    player.outgoingPackets.sendUpdateAllWidgetItems(EXCHANGE, lots);
    player.interfaceState.openWidget(EXCHANGE.widgetId, { slot: 'screen' });
};

/** The lot in the slot clicked, if the window is open and it is the item the client named. */
const lotOf = ({ player, itemId, itemSlot }: ItemInteractionAction) => {
    const lot = LOTS[itemSlot];
    return lot && gameId(lot.item) === itemId && player.interfaceState.findWidget(EXCHANGE.widgetId) ? lot : undefined;
};

/** UNVERIFIED (MT-26): the shops' own line, with tickets for coins. A recording of Value here would settle it. */
const value = (action: ItemInteractionAction): void => {
    const lot = lotOf(action);
    if (lot) {
        action.player.sendMessage(`${action.itemDetails.name}: currently costs ${lot.tickets.toLocaleString('en-US')} Archery Tickets.`);
    }
};

const buy = (action: ItemInteractionAction): void => {
    const { player } = action;
    const lot = lotOf(action);
    if (!lot) {
        return;
    }
    const ticket = gameId(TICKET);
    const held = player.inventory.amount(ticket);
    if (held < lot.tickets) {
        player.sendMessage(`You'd need ${lot.tickets.toLocaleString('en-US')} Archery Tickets to buy that.`);
        return;
    }
    const goods = { itemId: gameId(lot.item), amount: lot.amount };
    // The last of the tickets leave their slot to the goods
    if (!player.inventory.canFit(goods) && held !== lot.tickets) {
        player.sendMessage("You don't have enough inventory space to buy that.");
        return;
    }
    takeItems(player, ticket, lot.tickets);
    player.giveItem(goods);
};

export default {
    pluginId: 'rs:ranging_guild_ticket_exchange',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:ticket_merchant', options: 'trade', walkTo: true, handler: trade },
        { type: 'item_interaction', widgets: EXCHANGE, options: 'value', handler: value, cancelOtherActions: false },
        { type: 'item_interaction', widgets: EXCHANGE, options: 'buy', handler: buy, cancelOtherActions: false },
    ],
};
