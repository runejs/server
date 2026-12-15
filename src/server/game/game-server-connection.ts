import type { Socket } from 'net';

import { CLIENT_PACKET_SIZES, ZERO_TERMINATED, zeroTerminatedLength } from '@engine/net/client-packet-sizes';
import { handlePacket, incomingPackets } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';
import { ByteBuffer } from '@runejs/common';

export class GameServerConnection {
    private activePacketId: number | null = null;
    private activePacketSize: number | null = null;
    private activeBuffer: ByteBuffer | null;

    public constructor(
        private readonly clientSocket: Socket,
        private readonly player: Player,
    ) {}

    public decodeMessage(buffer?: ByteBuffer): void | Promise<void> {
        if (!this.activeBuffer) {
            if (!buffer) {
                logger.error(`No buffer provided to decodeMessage.`);
                return;
            } else {
                this.activeBuffer = buffer;
            }
        } else if (buffer) {
            const readable = this.activeBuffer.readable;
            const newBuffer = new ByteBuffer(readable + buffer.length);
            this.activeBuffer.copy(newBuffer, 0, this.activeBuffer.readerIndex);
            buffer.copy(newBuffer, readable, 0);
            this.activeBuffer = newBuffer;
        }

        if (this.activePacketId === null) {
            this.activePacketId = -1;
        }

        if (this.activePacketSize === null) {
            this.activePacketSize = -1;
        }

        const inCipher = this.player.inCipher;

        if (this.activePacketId === -1) {
            if (this.activeBuffer.readable < 1) {
                return;
            }

            this.activePacketId = this.activeBuffer.get('byte', 'u');
            this.activePacketId = (this.activePacketId - inCipher.rand()) & 0xff;
            const incomingPacket = incomingPackets.get(this.activePacketId);
            const clientSize = CLIENT_PACKET_SIZES.get(this.activePacketId);
            if (incomingPacket) {
                this.activePacketSize = incomingPacket.size;
            } else if (clientSize !== undefined) {
                // A message the client sends but nothing here handles: read past it, and stay in step
                this.activePacketSize = clientSize;
            } else {
                this.activePacketSize = -3;
            }
        }

        // Packet will provide the size
        if (this.activePacketSize === -1) {
            if (this.activeBuffer.readable < 1) {
                return;
            }

            this.activePacketSize = this.activeBuffer.get('byte', 'u');
        }

        // Text up to a zero byte: wait until the terminator is here, then take exactly that much
        if (this.activePacketSize === ZERO_TERMINATED) {
            const length = zeroTerminatedLength(
                this.activeBuffer,
                this.activeBuffer.readerIndex,
                this.activeBuffer.readerIndex + this.activeBuffer.readable,
            );
            if (length === null) {
                return;
            }
            this.activePacketSize = length;
        }

        // Packet has no set size
        let clearBuffer = false;
        if (this.activePacketSize === -3) {
            if (this.activeBuffer.readable < 1) {
                return;
            }

            this.activePacketSize = this.activeBuffer.readable;
            clearBuffer = true;
        }

        if (this.activeBuffer.readable < this.activePacketSize) {
            return;
        }

        // read packet data; a packet with no data (the client closing its interfaces) is handled all the same
        const packetData = new ByteBuffer(this.activePacketSize);
        if (this.activePacketSize !== 0) {
            this.activeBuffer.copy(packetData, 0, this.activeBuffer.readerIndex, this.activeBuffer.readerIndex + this.activePacketSize);
            this.activeBuffer.readerIndex += this.activePacketSize;
        }

        if (!incomingPackets.has(this.activePacketId) && CLIENT_PACKET_SIZES.has(this.activePacketId)) {
            logger.info(`Unhandled client packet ${this.activePacketId} (${this.activePacketSize} bytes) skipped.`);
        } else if (!handlePacket(this.player, this.activePacketId, this.activePacketSize, packetData)) {
            logger.error(
                `Player packets out of sync for ${this.player.username}, resetting packet buffer...`,
                `If you're seeing this, there's a packet that needs fixing. :)`,
            );
            clearBuffer = true;
        }

        if (clearBuffer) {
            this.activeBuffer = null;
        }

        this.activePacketId = null;
        this.activePacketSize = null;

        if (this.activeBuffer !== null && this.activeBuffer.readable > 0) {
            this.decodeMessage();
        }
    }

    public connectionDestroyed(): void {
        logger.info(`Connection destroyed.`);
        // Logged out at once, or kept in the world for a while when an encounter holds them
        this.player?.connectionLost();
    }

    public closeSocket(): void {
        this.clientSocket.destroy();
    }
}
