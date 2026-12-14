import { readdirSync } from 'fs';
import { join } from 'path';
import { CLIENT_PACKET_SIZES, ZERO_TERMINATED, zeroTerminatedLength } from './client-packet-sizes';

interface Definition {
    opcode: number;
    size: number;
}

/** Every inbound packet the server registers, read from the handler files. */
const registered = (): Definition[] => {
    const directory = join(__dirname, 'inbound-packets');
    return readdirSync(directory)
        .filter(name => name.endsWith('.packet.ts'))
        .flatMap(name => {
            const exported = require(join(directory, name)).default as Definition | Definition[];
            return Array.isArray(exported) ? exported : [exported];
        });
};

describe("the client's packet sizes", () => {
    test('agree with every handler that knows the same opcode', () => {
        const disagreements = registered()
            .filter(packet => CLIENT_PACKET_SIZES.has(packet.opcode) && CLIENT_PACKET_SIZES.get(packet.opcode) !== packet.size)
            .map(packet => `${packet.opcode}: handler ${packet.size}, client ${CLIENT_PACKET_SIZES.get(packet.opcode)}`);
        expect(disagreements).toEqual([]);
    });

    test('include the third interface item option, which the server once threw away', () => {
        expect(CLIENT_PACKET_SIZES.get(163)).toBe(8);
        expect(registered().some(packet => packet.opcode === 163)).toBe(true);
    });

    test('a command is read up to its zero byte, leaving the message behind it whole', () => {
        // "move 1 2", its zero byte, then the opcode and one byte of the next message
        const bytes = Uint8Array.from([...Buffer.from('move 1 2'), 0, 160, 1]);
        expect(zeroTerminatedLength(bytes, 0, bytes.length)).toBe(9);
        expect(zeroTerminatedLength(bytes, 0, 5)).toBeNull();
        expect(CLIENT_PACKET_SIZES.get(246)).toBe(ZERO_TERMINATED);
    });
});
