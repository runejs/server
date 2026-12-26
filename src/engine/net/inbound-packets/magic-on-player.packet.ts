import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { World } from '@engine/world/world';

/**
 * A spell cast on another player: the spell button's packed id (widget in the high half, child in the low) as
 * the client writes a middle-endian int, bytes for the third, fourth, first and second places, then the
 * player's index as a little-endian short.
 */
const magicOnPlayerPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const third = buffer.get('byte', 'u');
    const fourth = buffer.get('byte', 'u');
    const first = buffer.get('byte', 'u');
    const second = buffer.get('byte', 'u');
    const packed = ((fourth << 24) | (third << 16) | (second << 8) | first) >>> 0;
    const playerIndex = buffer.get('short', 'u', 'le') - 1;

    if (playerIndex < 0 || playerIndex > World.MAX_PLAYERS - 1) {
        return;
    }
    const otherPlayer = activeWorld.playerList[playerIndex];
    if (!otherPlayer || otherPlayer === player) {
        return;
    }

    player.shutChatBox();
    player.actionPipeline.call('magic_on_player', player, otherPlayer, packed >>> 16, packed & 0xffff);
};

export default [
    {
        opcode: 221,
        size: 6,
        handler: magicOnPlayerPacket,
    },
];
