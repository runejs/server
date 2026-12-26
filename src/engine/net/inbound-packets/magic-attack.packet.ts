import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

/**
 * A spell cast on an NPC: the NPC's index, then the spell button's packed id (widget in the high half, child
 * in the low) as the client writes a middle-endian int: bytes for the third, fourth, first and second places.
 */
const magicAttackPacket = (player: Player, packet: PacketData) => {
    const { buffer } = packet;
    const npcWorldIndex = buffer.get('short', 'u');
    const third = buffer.get('byte', 'u');
    const fourth = buffer.get('byte', 'u');
    const first = buffer.get('byte', 'u');
    const second = buffer.get('byte', 'u');
    const packed = ((fourth << 24) | (third << 16) | (second << 8) | first) >>> 0;
    const widgetId = packed >>> 16;
    const widgetChildId = packed & 0xffff;

    const npc = activeWorld.npcList[npcWorldIndex];
    // An NPC in another player's personal instance is not there for this one
    if (!npc || !npc.visibleTo(player)) {
        return;
    }

    player.shutChatBox();
    player.actionPipeline.call('magic_on_npc', npc, player, widgetId, widgetChildId);
};

export default [
    {
        opcode: 253,
        size: 6,
        handler: magicAttackPacket,
    },
];
