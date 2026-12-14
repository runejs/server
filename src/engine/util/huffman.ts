import type { Filestore } from '@runejs/filestore';

/**
 * The game's chat compression, as the 435 client's `HuffmanEncoding` does it: a canonical code built from the
 * cache's table of 256 code lengths (index 10, file `huffman`). Public chat and forced player text travel as a
 * smart of the text's length followed by the coded bits; the server only relayed what clients encoded until it
 * needed to put words in a player's mouth.
 */
export class Huffman {
    private readonly masks: number[];
    private keys: number[];

    public constructor(private readonly sizes: Uint8Array) {
        this.masks = new Array<number>(sizes.length).fill(0);
        this.keys = new Array<number>(8).fill(0);
        const codes = new Array<number>(33).fill(0);
        let next = 0;
        for (let symbol = 0; symbol < sizes.length; symbol++) {
            const size = sizes[symbol];
            if (size === 0) {
                continue;
            }
            const bit = 1 << (32 - size);
            const code = codes[size];
            this.masks[symbol] = code;
            let following: number;
            if ((bit & code) === 0) {
                for (let shorter = size - 1; shorter >= 1; shorter--) {
                    const other = codes[shorter];
                    if (other !== code) {
                        break;
                    }
                    const otherBit = 1 << (32 - shorter);
                    if ((other & otherBit) === 0) {
                        codes[shorter] = other | otherBit;
                    } else {
                        codes[shorter] = codes[shorter - 1];
                        break;
                    }
                }
                following = code | bit;
            } else {
                following = codes[size - 1];
            }
            codes[size] = following;
            for (let longer = size + 1; longer <= 32; longer++) {
                if (codes[longer] === code) {
                    codes[longer] = following;
                }
            }
            // The decoding tree, walked bit by bit
            let node = 0;
            for (let depth = 0; depth < size; depth++) {
                if (((0x80000000 >>> depth) & code) !== 0) {
                    if (this.keys[node] === 0) {
                        this.keys[node] = next;
                    }
                    node = this.keys[node];
                } else {
                    node++;
                }
                while (node >= this.keys.length) {
                    this.keys = this.keys.concat(new Array<number>(this.keys.length).fill(0));
                }
            }
            if (node >= next) {
                next = node + 1;
            }
            this.keys[node] = ~symbol;
        }
    }

    /**
     * The text's bytes as coded bits, without the length.
     */
    public compress(text: Buffer): Buffer {
        const out = Buffer.alloc(text.length * 4 + 1);
        let bitPosition = 0;
        let current = 0;
        for (const byte of text) {
            const mask = this.masks[byte];
            const size = this.sizes[byte];
            if (size === 0) {
                throw new Error(`No codeword for data value ${byte}`);
            }
            let index = bitPosition >> 3;
            let offset = bitPosition & 7;
            bitPosition += size;
            current &= -offset >> 31;
            const last = index + ((size + offset - 1) >> 3);
            offset += 24;
            out[index] = current = current | (mask >>> offset);
            while (index < last) {
                index++;
                offset -= 8;
                out[index] = current = offset < 0 ? mask << -offset : mask >>> offset;
            }
        }
        return out.subarray(0, (bitPosition + 7) >> 3);
    }

    /**
     * Decodes `length` bytes of text from coded bits.
     */
    public decompress(bits: Buffer, length: number): Buffer {
        const out = Buffer.alloc(length);
        let written = 0;
        let node = 0;
        for (let index = 0; written < length && index < bits.length; index++) {
            for (let bit = 7; bit >= 0 && written < length; bit--) {
                node = (bits[index] >> bit) & 1 ? this.keys[node] : node + 1;
                const symbol = this.keys[node];
                if (symbol < 0) {
                    out[written++] = ~symbol;
                    node = 0;
                }
            }
        }
        return out;
    }

    /**
     * A chat message as the player update block carries it: the length as a smart, then the coded text.
     */
    public encodeChat(text: string): Buffer {
        const bytes = Buffer.from(text, 'latin1');
        const length =
            bytes.length < 128 ? Buffer.from([bytes.length]) : Buffer.from([((bytes.length + 32768) >> 8) & 0xff, bytes.length & 0xff]);
        return Buffer.concat([length, this.compress(bytes)]);
    }
}

let chat: Huffman | null = null;

/**
 * The chat code from the cache, read once.
 */
export const chatHuffman = (store: Filestore): Huffman => {
    if (!chat) {
        const table = store.getIndex('binary').getFile('huffman');
        if (!table) {
            throw new Error('The cache has no huffman table');
        }
        chat = new Huffman(new Uint8Array(table.decompress()));
    }
    return chat;
};
