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
