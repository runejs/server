import { ByteBuffer } from '@runejs/common';
import { Bzip2, Gzip } from '@runejs/common/compress';
import { Crc32 } from '@runejs/common/crc32';

/**
 * The compression byte at the start of every stored file: 0 none, 1 bzip2 (without the "BZh1" header), 2 gzip.
 */
export type Compression = 0 | 1 | 2;

export interface Container {
    compression: Compression;
    /** The uncompressed payload. */
    data: Buffer;
    /** The trailing version short, when the container has one (groups do, reference tables do not). */
    version?: number;
}

/**
 * The gzip header's byte for the system that wrote it, which zlib sets to 19 on a Mac and 3 on Linux; all else is the same. A group
 * whose bytes differ is one every client fetches again, so a cache built on a Mac says what the deployed server's own build says.
 */
const GZIP_SYSTEM_BYTE = 9;
const GZIP_UNIX = 3;

const bzip2RoundTrips = (payload: Buffer, data: Buffer): boolean => {
    try {
        return Buffer.from(Bzip2.decompress(ByteBuffer.fromNodeBuffer(Buffer.from(payload)))).equals(data);
    } catch {
        return false;
    }
};

/**
 * Wraps file data the way it is stored on disk and served to the client: a compression byte, the compressed
 * length, the uncompressed length when compressed, the payload, and the optional version trailer.
 */
export const encodeContainer = (data: Buffer, wanted: Compression, version?: number): Buffer => {
    let payload: Buffer;
    let compression = wanted;
    if (compression === 1) {
        payload = Buffer.from(Bzip2.compress(ByteBuffer.fromNodeBuffer(data)));
        // compressjs's bzip2 encoder writes a corrupt stream for some inputs (it fails its own selector assert; the
        // 435's index 0 reference table with one more group is one). The client reads gzip as well, so such data goes in gzip instead.
        if (!bzip2RoundTrips(payload, data)) {
            compression = 2;
        }
    }
    if (compression === 0) {
        payload = data;
    } else if (compression === 1) {
        payload = payload!;
    } else if (compression === 2) {
        payload = Buffer.from(Gzip.compress(ByteBuffer.fromNodeBuffer(data)));
        payload[GZIP_SYSTEM_BYTE] = GZIP_UNIX;
    } else {
        throw new Error(`Unknown compression type ${compression}.`);
    }

    const header = compression === 0 ? 5 : 9;
    const out = Buffer.alloc(header + payload.length + (version === undefined ? 0 : 2));
    out.writeUInt8(compression, 0);
    out.writeInt32BE(payload.length, 1);
    if (compression !== 0) {
        out.writeInt32BE(data.length, 5);
    }
    payload.copy(out, header);
    if (version !== undefined) {
        out.writeUInt16BE(version, header + payload.length);
    }
    return out;
};

/**
 * Unwraps a stored file. `hasVersion` is not needed: whatever follows the payload is the version trailer.
 */
export const decodeContainer = (container: Buffer): Container => {
    const compression = container.readUInt8(0) as Compression;
    const length = container.readInt32BE(1);
    const header = compression === 0 ? 5 : 9;
    const payload = container.subarray(header, header + length);
    let data: Buffer;
    if (compression === 0) {
        data = Buffer.from(payload);
    } else if (compression === 1) {
        data = Buffer.from(Bzip2.decompress(ByteBuffer.fromNodeBuffer(Buffer.from(payload))));
    } else if (compression === 2) {
        data = Buffer.from(Gzip.decompress(ByteBuffer.fromNodeBuffer(Buffer.from(payload))));
    } else {
        throw new Error(`Unknown compression type ${compression}.`);
    }
    if (compression !== 0 && data.length !== container.readInt32BE(5)) {
        throw new Error(`Container decompressed to ${data.length} bytes, its header says ${container.readInt32BE(5)}.`);
    }
    const rest = container.length - header - length;
    return { compression, data, version: rest >= 2 ? container.readUInt16BE(header + length) : undefined };
};

let crcReady = false;

/**
 * The CRC-32 the client and the update server check for a stored file. A version trailer is not part of it.
 */
export const containerCrc = (container: Buffer, hasVersion: boolean): number => {
    if (!crcReady) {
        Crc32.init();
        crcReady = true;
    }
    const length = hasVersion ? container.length - 2 : container.length;
    return Crc32.update(0, length, ByteBuffer.fromNodeBuffer(container));
};
