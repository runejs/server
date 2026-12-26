import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

export default {
    opcode: 238,
    size: 4,
    // With its sign: the client itself sends none below nought, and whoever makes one up is asking for none, not for four thousand million
    handler: (player: Player, packet: PacketData) => player.numericInputEvent.next(packet.buffer.get('int')),
};
