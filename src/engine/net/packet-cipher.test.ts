import { Isaac } from './isaac';
import { OutboundPacketHandler } from './outbound-packet-handler';
import { Packet, PacketType } from './packet';

/**
 * The client deciphers opcodes in the order the packets come, so they are enciphered as they are sent: one enciphered and
 * never sent, or sent out of turn, leaves the client a step out for good, and it reads the next as another packet.
 */
describe('the cipher', () => {
    const SEED = [1, 2, 3, 4];
    const LOGOUT = 181;
    const CONFIG = 222;

    const handlerWith = (written: Buffer[]) => {
        const socket = { destroyed: false, write: (buffer: Buffer) => written.push(buffer) };
        const player = { socket, outCipher: new Isaac(SEED), metadata: {} };
        return new OutboundPacketHandler(player as any);
    };

    it('has the client read the logout with packets still queued as the player logs out, which come before it', () => {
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

    it('has the client read a packet queued behind the update packets, which goes out before them', () => {
        const written: Buffer[] = [];
        const handler = handlerWith(written);
        const update = new Packet(92, PacketType.DYNAMIC_LARGE);
        update.put(7);
        handler.queue(update, true);
        handler.updateClientConfig(10, 1);
        handler.flushQueue();
        handler.updateClientConfig(11, 1);
        handler.flushQueue();

        const bytes = Buffer.concat(written);
        const client = new Isaac(SEED);
        const opcodeAt = (index: number) => (bytes[index] - client.rand()) & 0xff;
        // The config first, then the update (its opcode, a short of length, a byte), then the next tick's config
        expect([opcodeAt(0), opcodeAt(4), opcodeAt(8)]).toEqual([CONFIG, 92, CONFIG]);
    });

    it('has only the logout sent when nothing is queued', () => {
        const written: Buffer[] = [];
        handlerWith(written).logout();
        expect(Buffer.concat(written)).toHaveLength(1);
    });

    it('has a client that reconnects read from the first packet with its own cipher, and of the old queue only what lasts', () => {
        const old: Buffer[] = [];
        const written: Buffer[] = [];
        const socketTo = (to: Buffer[]) => ({ destroyed: false, write: (buffer: Buffer) => to.push(buffer) });
        const player = { socket: socketTo(old), outCipher: new Isaac(SEED), metadata: {} };
        const handler = new OutboundPacketHandler(player as any);
        handler.updateClientConfig(10, 1);
        handler.flushQueue();
        handler.updateClientConfig(11, 1);
        handler.chatboxMessage('Too late now.');

        const AGAIN = [9, 8, 7, 6];
        player.outCipher = new Isaac(AGAIN);
        handler.attach(socketTo(written) as any);
        handler.updateClientConfig(12, 1);
        handler.logout();

        const bytes = Buffer.concat(written);
        const client = new Isaac(AGAIN);
        const opcodeAt = (index: number) => (bytes[index] - client.rand()) & 0xff;
        expect([opcodeAt(0), opcodeAt(4), opcodeAt(8)]).toEqual([CONFIG, CONFIG, LOGOUT]);
        expect(bytes).toHaveLength(9);
        expect(Buffer.concat(old)).toHaveLength(4);
    });

    it('keeps for a client that is gone what it is to find when it is back: a tab, a hint, and no sound, map or update', () => {
        const written: Buffer[] = [];
        const gone = { destroyed: true, write: () => undefined };
        const player = { socket: gone, outCipher: new Isaac(SEED), metadata: {} };
        const handler = new OutboundPacketHandler(player as any);
        const TAB = 140;
        const NO_HINT = 186;
        handler.sendTabWidget(0, 92);
        handler.playSound(62);
        handler.queue(new Packet(92, PacketType.DYNAMIC_LARGE), true);
        handler.hideHintIcon();
        handler.flushQueue();

        handler.attach({ destroyed: false, write: (buffer: Buffer) => written.push(buffer) } as any);
        handler.flushQueue();
        const bytes = Buffer.concat(written);
        const client = new Isaac(SEED);
        const opcodeAt = (index: number) => (bytes[index] - client.rand()) & 0xff;
        // The tab: its opcode, a short and a byte
        expect([opcodeAt(0), opcodeAt(4)]).toEqual([TAB, NO_HINT]);
        expect(bytes).toHaveLength(4 + 7);
    });
});
