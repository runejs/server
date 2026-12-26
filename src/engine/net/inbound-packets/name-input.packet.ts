import type { PacketData } from '@engine/net/inbound-packet-handler';
import { longToString } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';

/** A name typed into the client's "Enter name:" (SubmitChatboxWidgetNameInputMessageEncoder). */
export default {
    opcode: 86,
    size: 8,
    handler: (player: Player, packet: PacketData) => player.nameInputEvent.next(longToString(BigInt(packet.buffer.get('LONG')))),
};
