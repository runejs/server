import { findNpc } from '@engine/config/config-handler';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { World } from '@engine/world/world';
import { logger } from '@runejs/common';
import { dropClick, isForAnotherForm, offers } from './other-forms';
import { isOutOfSight } from './out-of-sight';

const npcInteractionPacket = (player: Player, packet: PacketData) => {
    const { buffer, packetId } = packet;

    const packetReaders: Record<number, () => number> = {
        63: () => buffer.get('short', 'u', 'le'),
        116: () => buffer.get('short', 'u', 'le'),
        57: () => buffer.get('short', 'u'),
        // The fourth and fifth options, as the 435 client encodes them (NPCInteractionMessageEncoder)
        0: () => buffer.get('short', 'u'),
        153: () => buffer.get('short', 'u', 'le'),
    };
    const npcIndex = packetReaders[packetId]();

    if (npcIndex < 0 || npcIndex > World.MAX_NPCS - 1) {
        return;
    }

    const npc = activeWorld.npcList[npcIndex];
    // An NPC in another player's personal instance is not there for this one
    if (!npc || !npc.visibleTo(player)) {
        return;
    }

    const position = npc.position;

    if (isOutOfSight(player, position)) {
        return;
    }

    const actions = {
        63: 0, // Usually the Talk-to option
        57: 1, // Usually the Attack option
        116: 2, // Usually the Pickpocket option
        0: 3, // Usually Trade, on a shopkeeper with Talk-to first
        153: 4,
    };

    const morphedNpc = player.getMorphedNpcDetails(npc);
    const isShownNobody = !!npc.childrenIds && !morphedNpc;
    const options = morphedNpc?.options || npc.options;

    const actionIdx = actions[packetId];
    if ((isShownNobody || !offers(options, actionIdx)) && isForAnotherForm(npc.childrenIds, actionIdx, id => findNpc(id)?.options)) {
        dropClick(`npc ${npc.id}`, actionIdx);
        return;
    }
    let optionName = `action-${actionIdx + 1}`;
    if (options && options.length >= actionIdx) {
        if (!options[actionIdx] || options[actionIdx].toLowerCase() === 'hidden') {
            // Invalid action
            logger.info(npc);
            logger.error(`1: Invalid npc ${morphedNpc?.gameId || npc.id} option ${actionIdx + 1}, options: ${JSON.stringify(options)}`);
            if (morphedNpc) {
                logger.warn(`Note: (id-${morphedNpc.gameId}) is a morphed NPC. The parent NPC is (id-${npc.id}).`);
            }
            return;
        }

        optionName = options[actionIdx];
    } else {
        // Invalid action
        logger.error(`2: Invalid npc ${morphedNpc?.gameId || npc.id} option ${actionIdx + 1}, options: ${JSON.stringify(options)}`);
        if (morphedNpc) {
            logger.warn(`Note: (id-${morphedNpc.gameId}) is a morphed NPC. The parent NPC is (id-${npc.id}).`);
        }
        return;
    }

    player.begins();
    player.actionPipeline.call('npc_interaction', player, npc, position, optionName.toLowerCase());
};

export default [
    {
        opcode: 63,
        size: 2,
        handler: npcInteractionPacket,
    },
    {
        opcode: 116,
        size: 2,
        handler: npcInteractionPacket,
    },
    {
        opcode: 57,
        size: 2,
        handler: npcInteractionPacket,
    },
    {
        opcode: 0,
        size: 2,
        handler: npcInteractionPacket,
    },
    {
        opcode: 153,
        size: 2,
        handler: npcInteractionPacket,
    },
];
