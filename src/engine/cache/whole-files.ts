import { ByteBuffer } from '@runejs/common';
import { decodeContainer, encryptedEnd, isZeroKey, xteaDecrypt } from './js5';

/**
 * Puts right how @runejs/filestore 0.17.0 reads a file that is stored uncompressed: it copies up to the file's length where its copy
 * wants the end, so the last five bytes, as many as stand before the file, came out as noughts. Loaded for its effect, wherever a
 * filestore is made: by the server (game-server.ts), the tools that make their own, and jest's settings. The package's other modules
 * call decompress through its exports, so the right one takes its place there.
 *
 * The package has two more faults, which nothing of ours meets and which are NOT put right here. An archive with gaps in its files' ids is
 * numbered anew from nought: varps from 286 on, inventories from 467, the floors (config archives 16, 5, 1 and 4), frame archives 240
 * and 596. And an archive in more than one chunk, as nearly all animation frames are (index 0), is cut wrong or throws. Whoever needs
 * one of these reads it with our own js5 (Js5Store.groupFiles), which has all three right.
 *
 * To go, with all that load it, once the package reads them whole: its test says when.
 */
interface Decompressed {
    compression: number;
    buffer: ByteBuffer | null;
    version: number;
}
type Decompress = (stored: ByteBuffer, keys?: number[]) => Decompressed;

const UNCOMPRESSED = 0;

// Not among what the package's main module gives, and to be written to, which an import may not be
const packaged: { decompress: Decompress } = require('@runejs/filestore/lib/filestore/data/compression');

/** The package's own, for the test that says when this module may go. */
export const asPackaged: Decompress = packaged.decompress;

const whole: Decompress = (stored, keys) => {
    if (!stored?.length || stored[0] !== UNCOMPRESSED) {
        return asPackaged(stored, keys);
    }
    const file = Buffer.from(stored);
    const { data, version } = decodeContainer(isZeroKey(keys) ? file : xteaDecrypt(file, keys!, 5, encryptedEnd(file)));
    return { compression: UNCOMPRESSED, buffer: new ByteBuffer(data), version: version ?? -1 };
};

packaged.decompress = whole;
