import { isDeepStrictEqual } from 'util';
import { Js5Store } from './js5';
import { Filestore } from '@runejs/filestore';
import { decodeObjectFile, encodeObjectFile, objectConfigFromDefinition } from './object-codec';

describe('the object codec', () => {
    const files = Js5Store.open('cache').groupFiles(2, 6);

    it('decodes, encodes and decodes every 435 object to the same definition', () => {
        const differing: number[] = [];
        for (const [id, file] of files) {
            const definition = decodeObjectFile(id, file);
            if (!isDeepStrictEqual(decodeObjectFile(id, encodeObjectFile(definition)), definition)) {
                differing.push(id);
            }
        }
        expect(files.size).toBe(19122);
        expect(differing).toEqual([]);
    });

    it('writes nothing the source did not set: no object encodes longer than the 435 file', () => {
        const longer = [...files]
            .filter(([id, file]) => encodeObjectFile(decodeObjectFile(id, file)).length > file.length)
            .map(([id]) => id);
        expect(longer).toEqual([]);
    });

    it('gives the server what @runejs/filestore gave it, for every 435 object', () => {
        const filestore = new Filestore('cache', { xteas: {} });
        const differing = [...files]
            .filter(
                ([id, file]) =>
                    !isDeepStrictEqual(
                        { ...objectConfigFromDefinition(decodeObjectFile(id, file)) },
                        { ...filestore.configStore.objectStore.getObject(id) },
                    ),
            )
            .map(([id]) => id);
        expect(differing).toEqual([]);
    });
});
