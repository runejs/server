import { Js5Store, containerCrc } from '@engine/cache/js5';
import { UpdateServer } from './update-server';

/**
 * Responses as the client reads them (`UpdateServer.java`): index, file, then the container without its version
 * trailer, with a 255 byte after every 512 bytes of the response.
 */
const unframe = (response: Buffer): { index: number; file: number; container: Buffer } => {
    const bytes: number[] = [];
    let column = 3;
    for (let i = 3; i < response.length; i++) {
        if (column === 512) {
            expect(response[i]).toBe(255);
            column = 1;
            continue;
        }
        bytes.push(response[i]);
        column++;
    }
    return { index: response[0], file: response.readUInt16BE(1), container: Buffer.from(bytes) };
};

describe('the update server', () => {
    const server = new UpdateServer('cache');
    const store = Js5Store.open('cache');

    it('serves every reference table as stored', () => {
        for (let index = 0; index < 13; index++) {
            const { container, file } = unframe(server.response(255, index)!);
            expect(file).toBe(index);
            expect(container.equals(store.read(255, index)!)).toBe(true);
        }
    });

    it('serves groups as stored, without their version trailer', () => {
        for (const [index, file] of [
            [2, 10],
            [2, 9],
            [7, 0],
            [7, 2352],
            [0, 0],
        ]) {
            const stored = store.read(index, file)!;
            const { container } = unframe(server.response(index, file)!);
            expect(container.equals(stored.subarray(0, stored.length - 2))).toBe(true);
        }
    });

    it('lists the CRC of every reference table in the CRC table', () => {
        const { container } = unframe(server.response(255, 255)!);
        for (let index = 0; index < 13; index++) {
            expect(container.readInt32BE(5 + index * 4)).toBe(containerCrc(store.read(255, index)!, false) | 0);
        }
    });

    it('has nothing for a file the cache does not hold', () => {
        expect(server.response(2, 4000)).toBeNull();
    });
});
