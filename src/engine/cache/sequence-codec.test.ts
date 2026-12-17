import { isDeepStrictEqual } from 'util';
import { Js5Store } from './js5';
import { SequenceDefinition, decodeSequenceFile, encodeSequenceFile } from './sequence-codec';

describe('the sequence codec', () => {
    const files = Js5Store.open('cache').groupFiles(2, 12);

    it('decodes, encodes and decodes every 435 sequence to the same definition, in the 435 format', () => {
        const differing = [...files]
            .filter(([id, file]) => {
                const definition = decodeSequenceFile(id, file, '435');
                return !isDeepStrictEqual(decodeSequenceFile(id, encodeSequenceFile(definition, '435'), '435'), definition);
            })
            .map(([id]) => id);
        expect(files.size).toBe(5108);
        expect(differing).toEqual([]);
    });

    it('re-encodes every 435 sequence in the newer format losslessly: every field the same', () => {
        const differing = [...files]
            .filter(([id, file]) => {
                const definition = decodeSequenceFile(id, file, '435');
                return !isDeepStrictEqual(decodeSequenceFile(id, encodeSequenceFile(definition, 'newer'), 'newer'), definition);
            })
            .map(([id]) => id);
        expect(differing).toEqual([]);
    });

    it('writes nothing the source did not set: no 435 sequence encodes longer than its file', () => {
        const longer = [...files]
            .filter(([id, file]) => encodeSequenceFile(decodeSequenceFile(id, file, '435'), '435').length > file.length)
            .map(([id]) => id);
        expect(longer).toEqual([]);
    });

    it('keeps frame sounds and more than 255 frames in the newer format, and refuses them in the 435', () => {
        const sequence = Object.assign(new SequenceDefinition(), {
            gameId: 1,
            frames: Array.from({ length: 300 }, (_, i) => ({ length: 2, frame: (1400 << 16) + i })),
            frameSounds: [0x123456, 0xabcdef],
        });
        expect(decodeSequenceFile(1, encodeSequenceFile(sequence, 'newer'), 'newer')).toEqual(sequence);
        expect(() => encodeSequenceFile(sequence, '435')).toThrow(/at most 255/);
        expect(() => encodeSequenceFile({ ...sequence, frames: [] } as SequenceDefinition, '435')).toThrow(/frame sounds/);
        expect(() => decodeSequenceFile(1, Buffer.from([13, 0, 0]), '435')).toThrow(/opcode 13, which the 435 format does not have/);
    });
});
