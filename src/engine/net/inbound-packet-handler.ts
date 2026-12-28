import { widgets } from '@engine/config/config-handler';
import { BUILD_DIR } from '@engine/config/directories';
import type { InboundRequest } from '@engine/world/actor/player/lock';
import { ITEM_CLICKS, LOGOUT_BUTTON } from '@engine/world/actor/player/lock';
import { type Player, Rights } from '@engine/world/actor/player/player';
import type { ByteBuffer } from '@runejs/common';
import { logger } from '@runejs/common';
import { getFiles } from '../util/files';

interface InboundPacket {
    opcode: number;
    size: number;
    handler: (player: Player, packet: PacketData) => void;
}

export interface PacketData {
    packetId: number;
    packetSize: number;
    buffer: ByteBuffer;
}

export const incomingPackets = new Map<number, InboundPacket>();

export const PACKET_DIRECTORY = `${BUILD_DIR}/net/inbound-packets`;

export async function loadPackets(): Promise<Map<number, InboundPacket>> {
    incomingPackets.clear();

    for await (const path of getFiles(PACKET_DIRECTORY, ['.packet.js'], true)) {
        const location = './inbound-packets' + path.substring(PACKET_DIRECTORY.length).replace('.js', '');
        const packet = require(location).default;
        if (Array.isArray(packet)) {
            packet.forEach(p => incomingPackets.set(p.opcode, p));
        } else {
            incomingPackets.set(packet.opcode, packet);
        }
    }

    return incomingPackets;
}

export function handlePacket(player: Player, packetId: number, packetSize: number, buffer: ByteBuffer): boolean {
    const incomingPacket = incomingPackets.get(packetId);

    if (!incomingPacket) {
        logger.info(`Unknown packet ${packetId} with size ${packetSize} received.`);
        return false;
    }

    // A known packet the player's holds refuse is read and dropped, so the stream stays in step
    if (player.lock.locked && !player.lock.accepts(inboundRequest(player, packetId, buffer))) {
        refused(player, packetId, buffer);
        return true;
    }
    // A script may count on what the player carries for as long as it holds them: Lost City 377 drops these too, without a word
    if (ITEM_CLICKS.has(packetId) && player.delayManager.holdsHands()) {
        return true;
    }

    new Promise<void>(resolve => {
        try {
            incomingPacket.handler(player, { packetId, packetSize, buffer });
        } catch (error) {
            logger.error(`Error handling inbound packet ${packetId} with size ${packetSize}`);
            logger.error(error);
        }
        resolve();
    });
    return true;
}

const WIDGET_INTERACTION = 132;
const BUTTON_CLICK = 64;

/**
 * Reads two big-endian shorts at an offset without moving the buffer's reader.
 */
const peekShort = (buffer: ByteBuffer, offset: number): number | undefined => {
    if (buffer.length < offset + 2) {
        return undefined;
    }
    return (buffer[offset] << 8) | buffer[offset + 1];
};

const inboundRequest = (player: Player, opcode: number, buffer: ByteBuffer): InboundRequest => ({
    opcode,
    // Widget interaction: child id, then widget id
    widgetId: opcode === WIDGET_INTERACTION ? peekShort(buffer, 2) : undefined,
    admin: player.rights === Rights.ADMIN,
    chatboxWidgetId: player.interfaceState.chatboxWidget?.widgetId ?? null,
});

/**
 * Tells the player why a click did nothing, where the game would: the logout button says why it is refused.
 */
const refused = (player: Player, opcode: number, buffer: ByteBuffer): void => {
    if (opcode !== BUTTON_CLICK) {
        return;
    }
    // Button click: widget id, then button id
    if (peekShort(buffer, 0) === widgets.logoutTab && peekShort(buffer, 2) === LOGOUT_BUTTON) {
        const reason = player.lock.logoutRefusal();
        if (reason) {
            player.sendMessage(reason);
        }
    }
};
