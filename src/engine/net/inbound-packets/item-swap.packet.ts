import { widgets } from '@engine/config/config-handler';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

const itemSwapPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const swapType = buffer.get('byte');
    const fromSlot = buffer.get('short', 'u');
    const toSlot = buffer.get('short', 'u', 'le');
    const containerId = buffer.get('short');
    const widgetId = buffer.get('short');

    if (toSlot < 0 || fromSlot < 0) {
        return;
    }

    // While a script holds the player nothing in the pack changes place, and the client, which has moved it already, is told so (Lost City
    // 377, InvButtonDHandler.ts)
    const { inventory } = widgets;
    if (player.delayManager.holdsHands() && widgetId === inventory.widgetId && containerId === inventory.containerId) {
        for (const slot of [fromSlot, toSlot].filter(each => each < player.inventory.size)) {
            player.outgoingPackets.sendUpdateSingleWidgetItem(inventory, slot, player.inventory.items[slot]);
        }
        return;
    }

    // Dragging an item is on the player's own initiative and interrupts their weak scripts
    player.interrupt('item');

    if (swapType === 0) {
        player.actionPipeline.call('item_swap', player, fromSlot, toSlot, { widgetId, containerId });
    } else if (swapType === 1) {
        player.actionPipeline.call('move_item', player, fromSlot, toSlot, { widgetId, containerId });
    }
};

export default {
    opcode: 83,
    size: 9,
    handler: itemSwapPacket,
};
