import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/** The packets a handler queued, as the client would read them: opcode first (no cipher), then the payload. */
const sent = (handler: OutboundPacketHandler): Buffer[] => (handler as unknown as { packetQueue: Buffer[] }).packetQueue;

describe('the client config packet', () => {
    const player = () =>
        ({
            socket: { destroyed: false },
            outCipher: null,
            lastMapRegionUpdatePosition: new Position(3200, 3200, 0),
            metadata: {},
        }) as unknown as Player;

    const send = (value: number): Buffer => {
        const handler = new OutboundPacketHandler(player());
        handler.updateClientConfig(668, value);
        return sent(handler)[0];
    };

    it('carries 0 to 127 in the short packet, as a signed byte', () => {
        const packet = send(127);
        expect(packet[0]).toBe(222);
        expect(packet.readInt8(1)).toBe(127);
    });

    it('sends 128 in the full-width packet: one signed byte would read -128', () => {
        const packet = send(128);
        expect(packet[0]).toBe(2);
        expect(packet.readInt32BE(1)).toBe(128);
    });
});
