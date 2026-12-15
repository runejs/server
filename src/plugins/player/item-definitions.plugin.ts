import { dynamicItems, onDynamicItem, widgets } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import { encodeDynamicItem } from '@engine/config/dynamic-items';
import { activeWorld } from '@engine/world';
import { CLIENT_FEATURE_DEFINITIONS, hasClientFeature, onClientReport } from '@engine/world/actor/player/client-features';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Items a running server adds (a quest's own items) are not in any client's cache, so each client is sent their
 * definitions: all of them once it has said, after logging in, that it can take them, and each one again whenever
 * one appears or changes. A client that cannot take them is sent nothing (it would be logged out by the packet).
 */

const send = (player: Player, item: ItemDetails): void => {
    player.outgoingPackets.sendDefinition('item', item.gameId, encodeDynamicItem(item));
};

/** The containers again, so slots drawn before the definitions arrived are drawn from them. */
const redraw = (player: Player): void => {
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.equipment, player.equipment);
    player.updateFlags.appearanceUpdateRequired = true;
};

/** Moves every stack of an item from its old id to its new one (a staged item merged into canon). */
const moveHeld = (player: Player, from: number, to: number): boolean => {
    let moved = false;
    for (const container of [player.inventory, player.equipment, player.bank]) {
        container.items.forEach((stack, slot) => {
            if (stack?.itemId === from) {
                container.set(slot, { itemId: to, amount: stack.amount }, false);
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
    const items = dynamicItems?.all() ?? [];
    for (const item of items) {
        send(player, item);
    }
    if (items.length > 0) {
        redraw(player);
    }
});

onDynamicItem((item, previousId) => {
    for (const player of activeWorld?.playerList ?? []) {
        if (!player) {
            continue;
        }
        const moved = previousId !== undefined && moveHeld(player, previousId, item.gameId);
        if (!hasClientFeature(player, CLIENT_FEATURE_DEFINITIONS)) {
            continue;
        }
        send(player, item);
        if (moved || player.inventory.has(item.gameId) || player.equipment.has(item.gameId)) {
            redraw(player);
        }
    }
});

export default {
    pluginId: 'rs:item_definitions',
    hooks: [],
};
