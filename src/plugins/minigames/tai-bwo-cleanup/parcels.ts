import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { depositToBank } from '@plugins/objects/bank/bank.plugin';
import { type Talk, asks, choose, say, says } from './talk';

/**
 * Rionasta's parcel service: "This service allows players to send items from their inventory to their banks, at a cost of 10 trading
 * sticks per item" (Jagex's Knowledge Base, article 1987). The window is the 435's own (323); the talk is the OSRS wiki's
 * Transcript:Rionasta, and that it takes neither coins nor trading sticks is the wiki's too.
 *
 * UNVERIFIED (CW-103): what is said as a parcel goes, and as coins or sticks are refused. A film of the window in use would settle it.
 */
const WINDOW = 323;
export const PARCELS = { widgetId: WINDOW, containerId: 2 };
const PRICE = 10;
const STICKS = 'rs:trading_sticks';
const REFUSED = ['rs:coins', STICKS];

const sticksOf = (player: Player): number => {
    const slot = player.inventory.findIndex(gameId(STICKS));
    return slot === -1 ? 0 : player.inventory.amountInStack(slot);
};
const showPack = (player: Player): void => player.outgoingPackets.sendUpdateAllWidgetItems(PARCELS, player.inventory);

export const sendParcel: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot } = details;
    const item = player.inventory.items[itemSlot];
    if (!player.interfaceState.findWidget(WINDOW) || item?.itemId !== itemId) {
        return;
    }
    if (REFUSED.some(key => gameId(key) === itemId)) {
        player.sendMessage("You can't send that by parcel.");
        return;
    }
    const purse = player.inventory.findIndex(gameId(STICKS));
    const held = sticksOf(player);
    if (held < PRICE) {
        player.sendMessage("You don't have enough trading sticks to send that.");
        return;
    }
    depositToBank(details, item.amount);
    if (player.inventory.items[itemSlot]?.itemId !== itemId) {
        if (held === PRICE) {
            player.removeItem(purse);
        } else {
            player.inventory.set(purse, { itemId: gameId(STICKS), amount: held - PRICE });
        }
    }
    showPack(player);
};

const COST = 'How much does it cost?';
const SEND = 'Can I send a parcel please?';
const HOW = 'What are trading sticks and how do I get some?';
const THANKS = 'Ok, thanks.';

export const runParcelService = async (talk: Talk): Promise<boolean> => {
    const { player } = talk;
    await say(
        talk,
        says("Well, it's funny you should ask that actually, I run the local parcel service to the mainland."),
        asks('Parcel service?'),
        says(
            "Yes, we sometimes get asked to send items back to the mainland. We can send items to individuals' bank accounts, for a small fee of course.",
        ),
    );
    let answers = [COST, SEND, THANKS];
    for (;;) {
        const chosen = await choose(talk, ...answers);
        if (chosen === undefined) {
            return false;
        }
        await say(talk, asks(chosen));
        if (chosen === THANKS) {
            return false;
        }
        if (chosen === COST) {
            await say(talk, says('It costs 10 trading sticks per item, unfortunately, even stackable items cost the same.'));
            answers = [HOW, SEND, THANKS];
        } else if (chosen === HOW) {
            await say(
                talk,
                says(
                    'Trading sticks are our local currency, you could perhaps earn some trading sticks by doing some work around the village.',
                ),
                says(
                    "Have a chat with Murcaily, I think he was looking for someone to help him, he works near the hardwood grove to the east of Trufitus' hut.",
                ),
            );
        } else if (sticksOf(player) < PRICE) {
            await say(talk, says("It costs at least 10 trading sticks to use this service. Sorry but you don't have enough."));
            answers = [HOW, THANKS];
        } else {
            await say(talk, says('Of course...which items would you like to send to your bank?'));
            player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
            showPack(player);
            return false;
        }
    }
};
