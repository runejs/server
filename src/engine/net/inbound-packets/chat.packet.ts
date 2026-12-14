import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

const chatPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const color = buffer.get('byte');
    const effects = buffer.get('byte');
    const data = Buffer.from(buffer.getSlice(buffer.readerIndex, buffer.length - buffer.readerIndex));
    player.updateFlags.addChatMessage({ color, effects, data });
};

export default {
    opcode: 75,
    // A size byte, then the colour, the effects and the packed text
    size: -1,
    handler: chatPacket,
};
