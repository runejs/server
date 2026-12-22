import { Isaac } from './isaac';
import { OutboundPacketHandler } from './outbound-packet-handler';

/**
 * Every packet's opcode is ciphered as it is queued, and the client deciphers them in the order they come: one that is
 * ciphered and never sent leaves the client a step behind for good, and the next, the logout, is read as another packet.
 */
describe('the logout packet', () => {
    const SEED = [1, 2, 3, 4];
    const LOGOUT = 181;
    const CONFIG = 222;

    const handlerWith = (written: Buffer[]) => {
        const socket = { destroyed: false, write: (buffer: Buffer) => written.push(buffer) };
        const player = { socket, outCipher: new Isaac(SEED), metadata: {} };
        return new OutboundPacketHandler(player as any);
    };

    it('is read by the client with packets still queued as the player logs out, and they come before it', () => {
        const written: Buffer[] = [];
        const handler = handlerWith(written);
        handler.updateClientConfig(10, 1);
        handler.updateClientConfig(11, 1);
        handler.logout();

        const bytes = Buffer.concat(written);
        const client = new Isaac(SEED);
        const opcodeAt = (index: number) => (bytes[index] - client.rand()) & 0xff;
        // A config packet is its opcode, a byte and a short
        expect([opcodeAt(0), opcodeAt(4), opcodeAt(8)]).toEqual([CONFIG, CONFIG, LOGOUT]);
        expect(bytes).toHaveLength(9);
    });

    it('is the only one sent when nothing is queued', () => {
        const written: Buffer[] = [];
        handlerWith(written).logout();
        expect(Buffer.concat(written)).toHaveLength(1);
    });
});
