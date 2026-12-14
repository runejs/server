import { readdirSync } from 'fs';
import { join } from 'path';
import { CLIENT_PACKET_SIZES } from './client-packet-sizes';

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
});
