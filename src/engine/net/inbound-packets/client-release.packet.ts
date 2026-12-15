import type { PacketData } from '@engine/net/inbound-packet-handler';
import { clientReported } from '@engine/world/actor/player/client-features';
import type { Player } from '@engine/world/actor/player/player';

/**
 * A RuneJS addition to the 435 protocol: a client sends this once, right after logging in. Its release version is in
 * the low 16 bits (0 from a development build; older development builds send nothing) and what it can take beyond 435
 * in the high 16 (see client-features.ts).
 */
const clientReleasePacket = (player: Player, packet: PacketData) => {
    clientReported(player, packet.buffer.get('int'));
};

export default {
    opcode: 200,
    size: 4,
    handler: clientReleasePacket,
};
