import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { World } from '@engine/world/world';
import { logger } from '@runejs/common';

const playerInteractionPacket = (player: Player, packet: PacketData) => {
    const { buffer, packetId } = packet;

    const packetReaders: Record<number, () => number> = {
        68: () => buffer.get('short', 'u', 'le'),
        211: () => buffer.get('short', 'u', 'le'),
        220: () => buffer.get('short', 'u'),
        96: () => buffer.get('short', 'u'),
    };

    const playerIndex = packetReaders[packetId]() - 1;

    if (playerIndex < 0 || playerIndex > World.MAX_PLAYERS - 1) {
        return;
    }

    const otherPlayer = activeWorld.playerList[playerIndex];
    if (!otherPlayer) {
        return;
    }

    const position = otherPlayer.position;
    const distance = Math.floor(position.distanceBetween(player.position));

    // Too far away
    if (distance > 16) {
        return;
    }

    const actions = {
        // Also what the client sends for "Accept challenge" on a challenge in the chatbox
        68: 0,
        211: 1,
        220: 2,
        // Also what the client sends for "Accept trade" on a trade request in the chatbox
        96: 3,
    };

    const playerOption = player.playerOptionAt(actions[packetId]);

    if (!playerOption) {
        logger.error(`Invalid player option ${actions[packetId]}!`);
        return;
    }

    player.shutChatBox();
    player.actionPipeline.call('player_interaction', player, otherPlayer, position, playerOption.option.toLowerCase());
};

export default [
    {
        opcode: 68,
        size: 2,
        handler: playerInteractionPacket,
    },
    {
        opcode: 211,
        size: 2,
        handler: playerInteractionPacket,
    },
    {
        opcode: 220,
        size: 2,
        handler: playerInteractionPacket,
    },
    {
        opcode: 96,
        size: 2,
        handler: playerInteractionPacket,
    },
];
