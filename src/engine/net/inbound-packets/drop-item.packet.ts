import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

const dropItemPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const widgetId = buffer.get('short', 'u', 'le');
    const containerId = buffer.get('short', 'u', 'le');
    const slot = buffer.get('short', 'u');
    const itemId = buffer.get('short', 'u', 'le');

    // Using an item is on the player's own initiative and interrupts their weak scripts
    player.interrupt('item');
    player.actionPipeline.call('item_interaction', player, itemId, slot, widgetId, containerId, 'drop');
};

export default {
    opcode: 29,
    size: 8,
    handler: dropItemPacket,
};
