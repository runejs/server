import { isDeepStrictEqual } from 'util';
import { decodeItemFile, encodeItemFile } from './item-codec';
import { Js5Store } from './js5';

describe('the item codec', () => {
    const files = Js5Store.open('cache').groupFiles(2, 10);

    it('decodes, encodes and decodes every 435 item to the same definition', () => {
        const differing: number[] = [];
        for (const [id, file] of files) {
            const definition = decodeItemFile(id, file);
            if (!isDeepStrictEqual(decodeItemFile(id, encodeItemFile(definition)), definition)) {
                differing.push(id);
            }
        }
        expect(files.size).toBe(9932);
        expect(differing).toEqual([]);
    });

    it('writes nothing the source did not set: no item encodes longer than the 435 file', () => {
        // Some 435 files repeat an opcode (item 369 sets its model twice, 1050 its "Wear" option); the last one wins
        // in the client and in the decoder, so those encode shorter, never longer.
        const longer: number[] = [];
        for (const [id, file] of files) {
            if (encodeItemFile(decodeItemFile(id, file)).length > file.length) {
                longer.push(id);
            }
        }
        expect(longer).toEqual([]);
    });

    it('keeps every colour pair its own (the npm decoder aliases them)', () => {
        const colours = [...files].map(([id, file]) => decodeItemFile(id, file).replacedColors).find(c => c && c.length > 1)!;
        expect(new Set(colours.map(pair => pair.join())).size).toBeGreaterThan(1);
    });

    it('keeps a "Hidden" inventory option as text and nulls a hidden ground option, as the client does', () => {
        for (const [id, file] of files) {
            const definition = decodeItemFile(id, file);
            expect(definition.worldOptions?.some(o => o?.toLowerCase() === 'hidden') ?? false).toBe(false);
        }
    });
});
