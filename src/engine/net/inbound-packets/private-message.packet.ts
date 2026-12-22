import type { PacketData } from '@engine/net/inbound-packet-handler';
import { longToString } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

export default {
    opcode: 207,
    // A size byte, then the recipient's name as a long and the packed text
    size: -1,
    handler: (player: Player, packet: PacketData) => {
        const { buffer } = packet;

        const nameLong = BigInt(buffer.get('long'));
        const username = longToString(nameLong).toLowerCase();
        const messageLength = buffer.length - 8;
        const messageBytes = new Array(messageLength);
        for (let i = 0; i < messageLength; i++) {
            messageBytes[i] = buffer[buffer.readerIndex + i];
        }

        const otherPlayer = activeWorld.findActivePlayerByUsername(username);
        if (otherPlayer) {
            otherPlayer.privateMessageReceived(player, messageBytes);
            // The 435's client writes the sender's own "To ..." line only when the message comes back to it
            player.outgoingPackets.echoPrivateMessage(username, messageBytes);
        }
    },
};
