/** XTEA keys, four signed 32-bit words; all zero means the data is not encrypted. */
export type XteaKey = [number, number, number, number];

const DELTA = 0x9e3779b9;
const ROUNDS = 32;

export const isZeroKey = (key: readonly number[] | undefined): boolean => !key || key.every(word => word === 0);

/**
 * Decrypts `data` from `start` to `end` in whole 8-byte blocks, as the client does a map square's container from
 * byte 5 (after its compression byte and length): a trailing part shorter than a block is left as it is.
 */
export const xteaDecrypt = (data: Buffer, key: readonly number[], start: number, end: number = data.length): Buffer => {
    const out = Buffer.from(data);
    if (isZeroKey(key)) {
        return out;
    }
    const k = key.map(word => word >>> 0);
    for (let at = start; at + 8 <= end; at += 8) {
        let v0 = out.readUInt32BE(at);
        let v1 = out.readUInt32BE(at + 4);
        let sum = Math.imul(DELTA, ROUNDS) >>> 0;
        for (let round = 0; round < ROUNDS; round++) {
            v1 = (v1 - ((((v0 << 4) ^ (v0 >>> 5)) + v0) ^ (sum + k[(sum >>> 11) & 3]))) >>> 0;
            sum = (sum - DELTA) >>> 0;
            v0 = (v0 - ((((v1 << 4) ^ (v1 >>> 5)) + v1) ^ (sum + k[sum & 3]))) >>> 0;
        }
        out.writeUInt32BE(v0, at);
        out.writeUInt32BE(v1, at + 4);
    }
    return out;
};

/**
 * Where a stored container's encrypted part ends: after its compressed payload and before the two-byte version
 * trailer, which is not encrypted. Decrypting the trailer too shifts the last block, and the payload reads wrong.
 */
export const encryptedEnd = (stored: Buffer): number => {
    const header = stored[0] === 0 ? 5 : 9;
    const length = stored.readUInt32BE(1);
    return stored.length - (stored.length - (header + length) >= 2 ? 2 : 0);
};
