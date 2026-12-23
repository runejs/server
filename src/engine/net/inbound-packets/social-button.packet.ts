import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

export default {
    opcode: 32,
    size: 3,
    handler: (player: Player, packet: PacketData) => {
        const { buffer } = packet;

        player.settings.publicChatMode = buffer.get('byte');
        activeWorld.social.setChatMode(player.social, buffer.get('byte'));
        player.settings.tradeMode = buffer.get('byte');
    },
};
