import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { worldItemFor } from '@engine/world/items/world-item-for';
import { Position } from '@engine/world/position';

const pickupItemPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const y = buffer.get('short', 'u');
    const itemId = buffer.get('short', 'u');
    const x = buffer.get('short', 'u', 'le');

    const worldItem = worldItemFor(player, new Position(x, y, player.position.level), itemId);
    if (worldItem) {
        player.shutChatBox();
        player.actionPipeline.call('spawned_item_interaction', player, worldItem, 'pick-up');
    }
};

export default {
    opcode: 85,
    size: 6,
    handler: pickupItemPacket,
};
