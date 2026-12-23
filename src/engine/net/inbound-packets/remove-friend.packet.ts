import type { PacketData } from '@engine/net/inbound-packet-handler';
import { longToString } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

export default {
    opcode: 255,
    size: 8,
    handler: (player: Player, packet: PacketData) => {
        const friendName = longToString(BigInt(packet.buffer.get('long')));
        if (friendName) {
            activeWorld.social.removeFriend(player.social, friendName);
        }
    },
};
