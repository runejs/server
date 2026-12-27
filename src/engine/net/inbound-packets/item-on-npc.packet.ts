import { widgets } from '@engine/config/config-handler';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { World } from '@engine/world/world';
import { logger } from '@runejs/common';
import { isOutOfSight } from './out-of-sight';

const itemOnNpcPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const npcIndex = buffer.get('short', 'u');
    const itemId = buffer.get('short', 'u');
    const itemSlot = buffer.get('short', 'u', 'le');
    const itemWidgetId = buffer.get('short');
    const itemContainerId = buffer.get('short');

    // Dropped while a script holds the player, as in Lost City 377 (OpNpcUHandler.ts)
    if (player.delayManager.holdsHands()) {
        return;
    }

    let usedItem;
    if (itemWidgetId === widgets.inventory.widgetId && itemContainerId === widgets.inventory.containerId) {
        if (itemSlot < 0 || itemSlot > 27) {
            return;
        }

        usedItem = player.inventory.items[itemSlot];
        if (!usedItem) {
            return;
        }

        if (usedItem.itemId !== itemId) {
            return;
        }
    } else {
        logger.warn(`Unhandled item on object case using widget ${itemWidgetId}:${itemContainerId}`);
    }

    if (npcIndex < 0 || npcIndex > World.MAX_NPCS - 1) {
        return;
    }

    const npc = activeWorld.npcList[npcIndex];
    // An NPC in another player's personal instance is not there for this one
    if (!npc || !npc.visibleTo(player)) {
        return;
    }

    const position = npc.position;

    if (isOutOfSight(player, position)) {
        return;
    }

    // Using an item is on the player's own initiative and interrupts their weak scripts
    player.begins('item');
    player.actionPipeline.call('item_on_npc', player, npc, position, usedItem, itemWidgetId, itemContainerId);
};

export default {
    opcode: 208,
    size: 10,
    handler: itemOnNpcPacket,
};
