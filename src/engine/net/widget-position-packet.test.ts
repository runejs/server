import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/** The packets a handler queued, as the client would read them: opcode first (no cipher), then the payload. */
const sent = (handler: OutboundPacketHandler): Buffer[] => (handler as unknown as { packetQueue: Buffer[] }).packetQueue;

describe('the widget position packet (if_setposition)', () => {
    it('carries x then y, as the 435 client reads them', () => {
        const handler = new OutboundPacketHandler({
            socket: { destroyed: false },
            outCipher: null,
            lastMapRegionUpdatePosition: new Position(3200, 3200, 0),
            metadata: {},
        } as unknown as Player);
        handler.moveWidgetChild(251, 0, 3, 16);
        const packet = sent(handler)[0];
        expect(packet[0]).toBe(3);
        expect(packet.readInt32BE(1)).toBe((251 << 16) | 0);
        // The client's SetWidgetPositionMessageDecoder: int, then x and y as little-endian shorts
        expect([packet.readInt16LE(5), packet.readInt16LE(7)]).toEqual([3, 16]);
    });
});
