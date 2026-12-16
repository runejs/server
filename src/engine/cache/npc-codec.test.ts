import { isDeepStrictEqual } from 'util';
import { Js5Store } from './js5';
import { Filestore } from '@runejs/filestore';
import { decodeNpcFile, encodeNpcFile, npcConfigFromDefinition } from './npc-codec';

describe('the NPC codec', () => {
    const files = Js5Store.open('cache').groupFiles(2, 9);

    it('decodes, encodes and decodes every 435 NPC to the same definition', () => {
        const differing: number[] = [];
        for (const [id, file] of files) {
            const definition = decodeNpcFile(id, file);
            if (!isDeepStrictEqual(decodeNpcFile(id, encodeNpcFile(definition)), definition)) {
                differing.push(id);
            }
        }
        expect(files.size).toBe(5046);
        expect(differing).toEqual([]);
    });

    it('writes nothing the source did not set: no NPC encodes longer than the 435 file', () => {
        // The 435 packer wrote each NPC's opcodes in an order of its own (NPC 1: options 31, 32, 30), which the client
        // reads in any order, so the codec writes them ascending. Some files repeat an opcode (NPC 6 sets option 31
        // twice, NPC 124 its stand animation): the last one wins, in the client as in the decoder, so those encode
        // shorter, never longer.
        const longer = [...files].filter(([id, file]) => encodeNpcFile(decodeNpcFile(id, file)).length > file.length).map(([id]) => id);
        expect(longer).toEqual([]);
    });

    it('gives the server what @runejs/filestore gave it, for every 435 NPC', () => {
        const filestore = new Filestore('cache', { xteas: {} });
        const differing = [...files]
            .filter(
                ([id, file]) =>
                    !isDeepStrictEqual(
                        { ...npcConfigFromDefinition(decodeNpcFile(id, file)) },
                        { ...filestore.configStore.npcStore.getNpc(id) },
                    ),
            )
            .map(([id]) => id);
        expect(differing).toEqual([]);
    });
});
