import { findItem, widgets } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { inWilderness } from '@plugins/combat/core/areas';
import { isDying } from '@plugins/combat/core/combat-state';
import { inRing } from '@plugins/minigames/duel-arena/arenas';
import { exchange } from '@plugins/world/two-saves';
import type { Subscription } from 'rxjs';
import { type Offer, inventoryLessOffer, offerItems, offerLess, offerMore, offerStillHeld, settle } from './trade-offer';

/**
 * Trading between two players, as 2004scape's trade script has it, on the 435 interfaces: a request, the offer screen
 * (335, the side panel 336) where both offer and both accept, then the confirm screen (334) where both accept again.
 * Changing an offer takes back both accepts. Closing either screen, by Decline, walking off, logging out or dying,
 * ends the trade for both. Offered items stay in the inventory until the trade is made (see `trade-offer.ts`); it is
 * made in one step, after checking both inventories still hold what was offered and have room for what they get.
 */
interface TradeScreens {
    offerScreen: { widgetId: number; yourOffer: number; theirOffer: number; tradingWith: number; accept: number; status: number };
    sidePanel: { widgetId: number; containerId: number };
    confirmScreen: {
        widgetId: number;
        question: number;
        accept: number;
        yourNothing: number;
        theirNothing: number;
        tradingWith: number;
        yourItems: { oneColumn: number; twoColumns: number };
        theirItems: { oneColumn: number; twoColumns: number };
    };
}

export const tradeScreens = (): TradeScreens => widgets.trade as TradeScreens;

/** The confirm screen lists up to this many items in one column, more in two (2004scape: "< 14"). */
const ONE_COLUMN_ITEMS = 13;

type Stage = 'offer' | 'confirm';

interface Side {
    player: Player;
    offer: Offer;
    accepted: boolean;
    closed: Subscription;
    offLogout: () => void;
}

interface Trade {
    stage: Stage;
    ended: boolean;
    sides: [Side, Side];
}

const trades = new WeakMap<Player, Trade>();
/** Whom each player last asked to trade. */
const requests = new WeakMap<Player, Player>();

export const stacks = (itemId: number): boolean => {
    const item = findItem(itemId);
    return Boolean(item && (item.stackable || item.bankNoteId != null));
};

const sideOf = (trade: Trade, player: Player): Side => (trade.sides[0].player === player ? trade.sides[0] : trade.sides[1]);
const otherSide = (trade: Trade, player: Player): Side => (trade.sides[0].player === player ? trade.sides[1] : trade.sides[0]);

export const sendItems = (player: Player, widget: { widgetId: number; containerId: number }, items: (Item | null)[]): void => {
    const container = new ItemContainer(Math.max(items.length, 28));
    container.setAll(items, false);
    player.outgoingPackets.sendUpdateAllWidgetItems(widget, container);
};

/** Whether a player is still in the world (not logged out). */
export const online = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const busy = (player: Player): boolean =>
    trades.has(player) || player.interfaceState.hasModalOpen() || player.lock.has('cutscene') || isDying(player);

/** Shows a side its own offer, its inventory less it, and the other side's offer, on the offer screen. */
const showOffers = (trade: Trade): void => {
    const screens = tradeScreens();
    for (const side of trade.sides) {
        const other = otherSide(trade, side.player);
        const { player } = side;
        sendItems(player, screens.sidePanel, inventoryLessOffer(player.inventory.items, side.offer));
        sendItems(
            player,
            { widgetId: screens.offerScreen.widgetId, containerId: screens.offerScreen.yourOffer },
            offerItems(player.inventory.items, side.offer),
        );
        sendItems(
            player,
            { widgetId: screens.offerScreen.widgetId, containerId: screens.offerScreen.theirOffer },
            offerItems(other.player.inventory.items, other.offer),
        );
    }
};

const setStatus = (trade: Trade, player: Player, text: string): void => {
    const screens = tradeScreens();
    if (trade.stage === 'offer') {
        player.outgoingPackets.updateWidgetString(screens.offerScreen.widgetId, screens.offerScreen.status, text);
    } else {
        player.outgoingPackets.updateWidgetString(screens.confirmScreen.widgetId, screens.confirmScreen.question, text);
    }
};

type Ending = 'declined' | 'logout' | 'death' | 'space' | 'changed' | 'unwritten' | 'made';

/**
 * Ends a trade for both: closes the screens still open, puts the inventory back in the client's own tab, and says
 * why to whoever did not end it themselves. `by` is the player whose doing ended it, if anyone's.
 */
const end = (trade: Trade, ending: Ending, by: Player | null): void => {
    if (trade.ended) {
        return;
    }
    trade.ended = true;
    const screens = tradeScreens();
    for (const side of trade.sides) {
        side.closed.unsubscribe();
        side.offLogout();
        trades.delete(side.player);
        requests.delete(side.player);
    }
    for (const side of trade.sides) {
        const { player } = side;
        if (!online(player) || (ending === 'logout' && player === by)) {
            continue;
        }
        // A player who declined closed their own screen already
        const screen = player.interfaceState.getWidget('screen');
        const tradeScreen =
            screen && (screen.widgetId === screens.offerScreen.widgetId || screen.widgetId === screens.confirmScreen.widgetId);
        if (tradeScreen && !(ending === 'declined' && player === by)) {
            player.interfaceState.closeAllSlots();
        }
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
        if (ending === 'made') {
            player.sendMessage('Accepted trade.');
        } else if (ending === 'unwritten') {
            // Ours: a server whose disk refuses is none of the game's
            player.sendMessage('The trade could not be saved, so it was not made. You still have what was yours.');
        } else if (player !== by && (ending === 'declined' || ending === 'logout' || ending === 'death')) {
            player.sendMessage('Other player declined trade.');
        }
    }
};

const watch = (trade: Trade, player: Player): Side => {
    const screens = tradeScreens();
    const side: Side = {
        player,
        offer: [],
        accepted: false,
        closed: player.interfaceState.closed.subscribe(event => {
            const { widgetId } = event.widget;
            if (widgetId === screens.offerScreen.widgetId || widgetId === screens.confirmScreen.widgetId) {
                end(trade, 'declined', player);
            }
        }),
        offLogout: player.onLogout(() => end(trade, 'logout', player)),
    };
    return side;
};

const open = (first: Player, second: Player): void => {
    const screens = tradeScreens();
    for (const player of [first, second]) {
        player.interfaceState.closeAllSlots();
    }
    const trade: Trade = { stage: 'offer', ended: false, sides: [] as unknown as [Side, Side] };
    trade.sides = [watch(trade, first), watch(trade, second)];
    for (const side of trade.sides) {
        const { player } = side;
        const other = otherSide(trade, player).player;
        trades.set(player, trade);
        requests.delete(player);
        player.outgoingPackets.updateWidgetString(
            screens.offerScreen.widgetId,
            screens.offerScreen.tradingWith,
            `Trading With: ${other.displayName}`,
        );
        player.outgoingPackets.updateWidgetString(screens.offerScreen.widgetId, screens.offerScreen.status, '');
        player.interfaceState.openWidget(screens.offerScreen.widgetId, { slot: 'screen', multi: true });
        player.interfaceState.openWidget(screens.sidePanel.widgetId, { slot: 'tabarea', multi: true });
    }
    showOffers(trade);
};

/** "Trade with" another player, or accepting their request from the chatbox: the same packet. */
export const requestTrade = (player: Player, other: Player): void => {
    if (inRing(player.position) || inRing(other.position)) {
        // On film: video nUwvlFkcsqA, 30 October 2007
        player.sendMessage("You can't trade in a duel arena.");
        return;
    }
    if (busy(other)) {
        // On film: video 6ot_WXoGYl8, 5 November 2006, at 2:43; Lost City and OSRS name the other player
        player.sendMessage('Other player is busy at the moment.');
        return;
    }
    player.sendMessage('Sending trade offer...');
    // On film: video vS_kBeGudFY, 9 May 2006, at 0:05. Either of the two being there is enough (Lost City's trade.rs2)
    if (inWilderness(player.position) || inWilderness(other.position)) {
        player.sendMessage('Trading in the Wilderness is dangerous - you might get killed!');
    }
    if (requests.get(other) === player) {
        open(other, player);
        return;
    }
    requests.set(player, other);
    other.sendMessage(`${player.displayName}:tradereq:`);
};

/** Any change to an offer takes back both accepts. */
const offersChanged = (trade: Trade): void => {
    for (const side of trade.sides) {
        side.accepted = false;
        setStatus(trade, side.player, '');
    }
    showOffers(trade);
};

/** Offers `amount` more of the item in an inventory slot. */
export const offer = (player: Player, slot: number, itemId: number, amount: number): void => {
    const trade = trades.get(player);
    if (!trade || trade.stage !== 'offer') {
        return;
    }
    const side = sideOf(trade, player);
    const item = player.inventory.items[slot];
    if (!item || item.itemId !== itemId) {
        return;
    }
    if (findItem(itemId)?.tradable === false) {
        player.sendMessage("You can't trade this item.");
        return;
    }
    const next = offerMore(player.inventory.items, side.offer, slot, amount, stacks);
    if (next === side.offer) {
        return;
    }
    side.offer = next;
    offersChanged(trade);
};

/** Takes back `amount` of the item at a place in the player's own offer. */
export const takeBack = (player: Player, place: number, itemId: number, amount: number): void => {
    const trade = trades.get(player);
    if (!trade || trade.stage !== 'offer') {
        return;
    }
    const side = sideOf(trade, player);
    if (side.offer[place]?.itemId !== itemId) {
        return;
    }
    side.offer = offerLess(side.offer, place, amount, stacks);
    offersChanged(trade);
};

/** The space check both 2004scape and we make: the one short of room is told so, and the other that they are. */
const refuseForSpace = (trade: Trade, clicker: Player, lacking: Player): void => {
    for (const side of trade.sides) {
        const { player } = side;
        // 2004scape ends the line with a full stop only for the player who clicked last
        const stop = player === clicker ? '.' : '';
        player.sendMessage(
            player === lacking
                ? `You don't have enough inventory space for this trade${stop}`
                : `Other player doesn't have enough inventory space for this trade${stop}`,
        );
    }
    end(trade, 'space', null);
};

const showConfirm = (trade: Trade): void => {
    const screens = tradeScreens();
    const confirm = screens.confirmScreen;
    trade.stage = 'confirm';
    for (const side of trade.sides) {
        side.accepted = false;
        const { player } = side;
        const other = otherSide(trade, player);
        player.interfaceState.openWidget(confirm.widgetId, { slot: 'screen' });
        player.outgoingPackets.updateWidgetString(confirm.widgetId, confirm.question, 'Are you sure you want to make this trade?');
        player.outgoingPackets.updateWidgetString(confirm.widgetId, confirm.tradingWith, `Trading with:\\n${other.player.displayName}`);
        const lists: [Offer, Player, { oneColumn: number; twoColumns: number }, number][] = [
            [side.offer, player, confirm.yourItems, confirm.yourNothing],
            [other.offer, other.player, confirm.theirItems, confirm.theirNothing],
        ];
        for (const [offered, owner, list, nothing] of lists) {
            const items = offerItems(owner.inventory.items, offered);
            player.outgoingPackets.updateWidgetString(confirm.widgetId, nothing, items.length === 0 ? 'Absolutely nothing!' : '');
            const shown = items.length > ONE_COLUMN_ITEMS ? list.twoColumns : list.oneColumn;
            const hidden = shown === list.oneColumn ? list.twoColumns : list.oneColumn;
            sendItems(player, { widgetId: confirm.widgetId, containerId: shown }, items);
            sendItems(player, { widgetId: confirm.widgetId, containerId: hidden }, []);
        }
    }
};

/** Makes the trade, all of it or none, on the disk too: both inventories are replaced together, or neither is. */
const make = (trade: Trade, clicker: Player): void => {
    const [first, second] = trade.sides;
    const held = (side: Side) => online(side.player) && offerStillHeld(side.player.inventory.items, side.offer);
    if (!held(first) || !held(second)) {
        end(trade, 'changed', null);
        return;
    }
    const settled = settle(first.player.inventory.items, first.offer, second.player.inventory.items, second.offer, stacks);
    if (!settled.settled) {
        refuseForSpace(trade, clicker, settled.lacksSpace === 'first' ? first.player : second.player);
        return;
    }
    const made = exchange(first.player, second.player, () => {
        first.player.inventory.setAll(settled.first);
        second.player.inventory.setAll(settled.second);
    });
    end(trade, made ? 'made' : 'unwritten', null);
};

/** Accept, on either screen. */
export const accept = (player: Player, stage: Stage): void => {
    const trade = trades.get(player);
    if (!trade || trade.stage !== stage) {
        return;
    }
    const side = sideOf(trade, player);
    const other = otherSide(trade, player);
    if (isDying(player) || isDying(other.player)) {
        // What the dying carry falls where they stand, and is no longer theirs to give: as an item of theirs clicked does nothing
        return;
    }
    side.accepted = true;
    if (!other.accepted) {
        if (stage === 'offer') {
            setStatus(trade, player, 'Waiting for other player...');
            setStatus(trade, other.player, 'Other player has accepted.');
        } else {
            setStatus(trade, player, 'Waiting for other player.');
            setStatus(trade, other.player, 'Other player has accepted.');
        }
        return;
    }
    if (stage === 'confirm') {
        make(trade, player);
        return;
    }
    const settled = settle(side.player.inventory.items, side.offer, other.player.inventory.items, other.offer, stacks);
    if (!settled.settled) {
        refuseForSpace(trade, player, settled.lacksSpace === 'first' ? player : other.player);
        return;
    }
    showConfirm(trade);
};

/** A player who dies stops trading. */
export const tradeEndsWithDeath = (player: Player): void => {
    const trade = trades.get(player);
    if (trade) {
        end(trade, 'death', player);
    }
};

/** Whether a player is trading, for whatever must not happen meanwhile. */
export const isTrading = (player: Player): boolean => trades.has(player);
