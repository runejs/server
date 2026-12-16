import { ByteBuffer } from '@runejs/common';
import { readLoginCacheCrcs } from '@server/gateway/gateway-server';
import { cacheStale } from './client-cache';

describe('a client with an older cache', () => {
    const built = [11, 22, 33, 44];

    it('is stale when its config archive (index 2) differs from the one the server built', () => {
        expect(cacheStale(built, [11, 22, 99, 44])).toBe(true);
    });

    it('is stale for the song archive (index 6) once the build adds songs to it', () => {
        expect(cacheStale(built, [11, 22, 33, 44, 0, 0, 7], [2])).toBe(false);
        const withSongs = [11, 22, 33, 44, 0, 0, 66];
        expect(cacheStale(withSongs, [11, 22, 33, 44, 0, 0, 7], [2, 6])).toBe(true);
        expect(cacheStale(withSongs, withSongs, [2, 6])).toBe(false);
    });

    it('is not stale for a difference in an archive the server does not build', () => {
        expect(cacheStale(built, [0, 0, 33, 0])).toBe(false);
    });

    it('is never stale without its CRCs, or before the server has built', () => {
        expect(cacheStale(built, undefined)).toBe(false);
        expect(cacheStale([], [1, 2, 3])).toBe(false);
    });
});

describe('the login block', () => {
    const block = (type: number, crcs: number[]): ByteBuffer => {
        const buffer = Buffer.alloc(7 + crcs.length * 4 + 10);
        buffer.writeUInt8(type, 0);
        buffer.writeUInt8(100, 1);
        buffer.writeInt32BE(435, 2);
        buffer.writeUInt8(0, 6);
        crcs.forEach((crc, i) => buffer.writeInt32BE(crc, 7 + i * 4));
        return ByteBuffer.fromNodeBuffer(buffer);
    };
    const crcs = Array.from({ length: 13 }, (_, i) => (i === 2 ? -123456789 : i * 1000));

    it('carries the 13 archive CRCs after the revision and the detail byte', () => {
        expect(readLoginCacheCrcs(block(16, crcs))).toEqual(crcs);
        expect(readLoginCacheCrcs(block(18, crcs))).toEqual(crcs);
    });

    it('is not mistaken for anything else', () => {
        expect(readLoginCacheCrcs(block(15, crcs))).toBeNull();
        expect(readLoginCacheCrcs(ByteBuffer.fromNodeBuffer(Buffer.from([16, 1, 2])))).toBeNull();
    });
});
