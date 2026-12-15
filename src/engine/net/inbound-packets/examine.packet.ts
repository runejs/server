import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { examineItem } from '@engine/world/config/item-examine';

const examinePacket = (player: Player, packet: PacketData) => {
    const { packetId, buffer } = packet;
    // Unsigned: item ids run to 65535 (quest items start at 30000), and no item, object or npc id is negative
    const id = buffer.get('short', 'u', 'le');

    let message;

    if (packetId === 151) {
        message = examineItem(id);
    } else if (packetId === 148) {
        message = activeWorld.examine.getObject(id);
    } else if (packetId === 247) {
        message = activeWorld.examine.getNpc(id);
    }

    if (message) {
        player.sendMessage(message);
    }
};

export default [
    {
        opcode: 148,
        size: 2,
        handler: examinePacket,
    },
    {
        opcode: 151,
        size: 2,
        handler: examinePacket,
    },
    {
        opcode: 247,
        size: 2,
        handler: examinePacket,
    },
];
