import { ZERO_TERMINATED } from '@engine/net/client-packet-sizes';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import { type Player, Rights } from '@engine/world/actor/player/player';

const commandPacket = (player: Player, packet: PacketData) => {
    const input = packet.buffer.getString();

    if (!input || input.trim().length === 0) {
        return;
    }

    const isConsole = packet.packetId === 246;

    const args = input.trim().split(' ');
    const command = args[0];

    args.splice(0, 1);
    if (player.rights !== Rights.ADMIN) {
        player.sendLogMessage('You need to be an administrator to use commands.', isConsole);
    } else {
        player.actionPipeline.call('player_command', player, command, isConsole, args);
    }
};

export default [
    {
        // The console and the shift-click move: text ending in a zero byte, with no size before it
        opcode: 246,
        size: ZERO_TERMINATED,
        handler: commandPacket,
    },
    {
        opcode: 248,
        size: -1,
        handler: commandPacket,
    },
];
