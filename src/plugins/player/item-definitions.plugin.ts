import { dynamicItems, findItem, liveAddedKeys, liveItemKeys, onDynamicItem, onItemChanged, widgets } from '@engine/config/config-handler';
import { encodeDynamicItem } from '@engine/config/dynamic-items';
import type { ItemDetails } from '@engine/config/item-config';
import { activeWorld } from '@engine/world';
import { CLIENT_FEATURE_DEFINITIONS, hasClientFeature, onClientReport } from '@engine/world/actor/player/client-features';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { serverConfig } from '@server/game/game-server';

/**
 * Items a running server adds (a quest's own items, static items added live) are not in any client's cache, and
 * static items edited live are not as the cache has them, so each client is sent their
 * definitions (a quest item still staged only to the players it is staged for, or who hold it): all of them once it
 * has said, after logging in, that it can take them, and each one again whenever
 * one appears or changes. A client that cannot take them is sent nothing (it would be logged out by the packet).
 */

/** The staged quest items each client has been sent, by id: those not for its player reach it only by being held. */
const sentStaged = new WeakMap<Player, Set<number>>();

const send = (player: Player, item: ItemDetails): void => {
    player.outgoingPackets.sendDefinition('item', item.gameId, encodeDynamicItem(item));
    if (dynamicItems?.playersFor(item.key)) {
        const sent = sentStaged.get(player) ?? new Set<number>();
        sent.add(item.gameId);
        sentStaged.set(player, sent);
    }
};

const watched = new WeakSet<Player>();

/**
 * A staged quest item that comes into a player's containers mid-session (picked up after another player dropped it)
 * is sent to their client then, if it has not been, and the containers redrawn, so it is never drawn as "null".
 */
const watchHeld = (player: Player): void => {
    if (watched.has(player)) {
        return;
    }
    watched.add(player);
    for (const container of [player.inventory, player.equipment, player.bank]) {
        container.containerUpdated.subscribe(event => {
            const item = event.item ? findItem(event.item.itemId) : null;
            if (!item || !dynamicItems?.playersFor(item.key) || sentStaged.get(player)?.has(item.gameId)) {
                return;
            }
            send(player, item);
            redraw(player);
        });
    }
};

/** The containers again, so slots drawn before the definitions arrived are drawn from them. */
const redraw = (player: Player): void => {
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.equipment, player.equipment);
    player.updateFlags.appearanceUpdateRequired = true;
};

const holds = (player: Player, item: ItemDetails): boolean =>
    [player.inventory, player.equipment, player.bank].some(container => container.has(item.gameId));

/**
 * Whether a player is sent an item's definition: every item, but a quest item still staged only to the players whose
 * staged beats bring it in, and to anyone who has come to hold it, so no client draws one it has not been sent.
 */
const isFor = (player: Player, item: ItemDetails): boolean => {
    const players = dynamicItems?.playersFor(item.key) ?? null;
    return !players || players.has(player.username) || holds(player, item);
};

/** Moves every stack of an item from its old id to its new one (a staged item merged into canon). */
const moveHeld = (player: Player, from: number, to: number): boolean => {
    let moved = false;
    for (const container of [player.inventory, player.equipment, player.bank]) {
        container.items.forEach((stack, slot) => {
            if (stack?.itemId === from) {
                container.set(slot, { ...stack, itemId: to }, false);
                moved = true;
            }
        });
    }
    return moved;
};

onClientReport(player => {
    if (!hasClientFeature(player, CLIENT_FEATURE_DEFINITIONS)) {
        return;
    }
    // Quest items, and static items added or edited live since the cache was built.
    const edited = liveItemKeys()
        .map(key => findItem(key))
        .filter((item): item is ItemDetails => !!item);
    const items = [...(dynamicItems?.all() ?? []).filter(item => isFor(player, item)), ...edited];
    for (const item of items) {
        send(player, item);
    }
    if (items.length > 0) {
        redraw(player);
    }
    watchHeld(player);
});

// A static item edited or added live: whoever can take it is sent its definition; who cannot, once an item exists
// that no cache has, is turned away as for quest items.
onItemChanged(item => {
    const added = liveAddedKeys().includes(item.key);
    for (const player of activeWorld?.playerList ?? []) {
        if (added && player?.metadata.clientReportChecked && !canShow(player)) {
            void turnAway(player);
        }
        if (player && hasClientFeature(player, CLIENT_FEATURE_DEFINITIONS)) {
            send(player, item);
            if (player.inventory.has(item.gameId) || player.equipment.has(item.gameId)) {
                redraw(player);
            }
        }
    }
});

onDynamicItem((item, previousId) => {
    for (const player of activeWorld?.playerList ?? []) {
        if (!player) {
            continue;
        }
        const moved = previousId !== undefined && moveHeld(player, previousId, item.gameId);
        if (!hasClientFeature(player, CLIENT_FEATURE_DEFINITIONS) || !isFor(player, item)) {
            continue;
        }
        send(player, item);
        if (moved || player.inventory.has(item.gameId) || player.equipment.has(item.gameId)) {
            redraw(player);
        }
    }
});

/** As the version check: time for the client to report, and for the player to read the notice. */
const REPORT_TICKS = 5;
const READ_TICKS = 8;

/** What a player whose client cannot show quest items is told, in chatbox lines. */
export const cannotShowLines = (download?: string): string[] => [
    'This world has items your client cannot show: it needs a newer RuneJS client.',
    download ? `Get the new client: ${download}` : 'Ask whoever sent you the client for the new one.',
    'You will be logged out in a few seconds.',
];

/**
 * A client without the definitions feature would draw a quest item as a nameless "null" with the wrong model, and
 * offer nothing for it: once a world has quest items, such a client is told to update and logged out, as the version
 * check does, whether it logs in afterwards or was already here when the first one appeared.
 */
const turnAway = async (player: Player): Promise<void> => {
    if (player.metadata.turnedAwayForItems) {
        return;
    }
    player.metadata.turnedAwayForItems = true;
    for (const line of cannotShowLines(serverConfig.clientDownload)) {
        player.sendMessage(line);
    }
    await schedule(READ_TICKS);
    if (activeWorld.playerOnline(player)) {
        player.logout();
    }
};

const canShow = (player: Player): boolean => hasClientFeature(player, CLIENT_FEATURE_DEFINITIONS);

onDynamicItem(() => {
    for (const player of activeWorld?.playerList ?? []) {
        if (player && player.metadata.clientReportChecked && !canShow(player)) {
            void turnAway(player);
        }
    }
});

const loggedIn = async ({ player }: { player: Player }): Promise<void> => {
    await schedule(REPORT_TICKS);
    player.metadata.clientReportChecked = true;
    const itemsNoCacheHas = (dynamicItems?.all().length ?? 0) + liveAddedKeys().length;
    if (activeWorld.playerOnline(player) && itemsNoCacheHas > 0 && !canShow(player)) {
        await turnAway(player);
    }
};

export default {
    pluginId: 'rs:item_definitions',
    hooks: [{ type: 'player_init', handler: loggedIn }],
};
