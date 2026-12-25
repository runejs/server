import type { PacketData } from '@engine/net/inbound-packet-handler';
import { longToString } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

export default {
    opcode: 28,
    size: 8,
    handler: (player: Player, packet: PacketData) =>
        activeWorld.social.removeIgnored(player.social, longToString(BigInt(packet.buffer.get('long')))),
};
