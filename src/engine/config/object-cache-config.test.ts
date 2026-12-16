import { isDeepStrictEqual } from 'util';
import { Js5Store } from '@engine/cache/js5';
import { decodeObjectFile, encodeObjectFile } from '@engine/cache/object-codec';
import { objectBlockFromDefinition, objectDefinitionFromBlock } from './object-cache-config';

describe("an object config's cache block", () => {
    const files = Js5Store.open('cache').groupFiles(2, 6);

    it('holds every 435 object: definition to block and back is the same definition, and the same file', () => {
        const differing: number[] = [];
        for (const [id, file] of files) {
            const definition = decodeObjectFile(id, file);
            const block = JSON.parse(JSON.stringify(objectBlockFromDefinition(definition, () => undefined)));
            const back = objectDefinitionFromBlock(id, block, () => undefined);
            if (!isDeepStrictEqual(back, definition) || !encodeObjectFile(back).equals(encodeObjectFile(definition))) {
                differing.push(id);
            }
        }
        expect(differing).toEqual([]);
    });

    it('names a transform child by key, a 435 object by number, and refuses one that is not an object', () => {
        const transforming = [...files].map(([id, file]) => decodeObjectFile(id, file)).find(object => object.transforms)!;
        const child = transforming.transforms!.children.find(id => id !== -1)!;
        expect(objectBlockFromDefinition(transforming, () => undefined).transforms!.children).toContain(`rs:object/${child}`);
        expect(objectBlockFromDefinition(transforming, id => (id === child ? 'pack:door' : undefined)).transforms!.children).toContain(
            'pack:door',
        );
        expect(() =>
            objectDefinitionFromBlock(1, { transforms: { varbit: 1, varp: null, children: ['pack:nothing'] } }, () => undefined),
        ).toThrow(/turns into pack:nothing, which is not an object/);
    });
});
