import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';

/**
 * A RuneJS addition to the 435 protocol: a release client sends its version once, right after logging in.
 * Development clients never send it.
 */
const clientReleasePacket = (player: Player, packet: PacketData) => {
    player.metadata.clientRelease = packet.buffer.get('int');
};

export default {
    opcode: 200,
    size: 4,
    handler: clientReleasePacket,
};
