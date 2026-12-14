import { Filestore } from '@runejs/filestore';
import { chatHuffman } from './huffman';

/**
 * The chat code against the cache's own table: what the server encodes, the client's decoding reads back.
 */
describe('the chat huffman code', () => {
    const huffman = chatHuffman(new Filestore('cache', { xteas: {} }));

    it.each(['For Camelot!', 'Raarrrrrgggggghhhhhhh!', 'hello world', 'a'.repeat(140)])('round-trips "%s"', text => {
        const encoded = huffman.encodeChat(text);
        const length = encoded[0] < 128 ? encoded[0] : ((encoded[0] << 8) | encoded[1]) - 32768;
        const bits = encoded.subarray(encoded[0] < 128 ? 1 : 2);
        expect(huffman.decompress(bits, length).toString('latin1')).toBe(text);
    });

    it('compresses: common letters take fewer than eight bits', () => {
        expect(huffman.compress(Buffer.from('eeeeeeee')).length).toBeLessThan(8);
    });
});
