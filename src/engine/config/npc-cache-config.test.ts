import { isDeepStrictEqual } from 'util';
import { Js5Store } from '@engine/cache/js5';
import { decodeNpcFile, encodeNpcFile } from '@engine/cache/npc-codec';
import { npcBlockFromDefinition, npcDefinitionFromBlock } from './npc-cache-config';

describe("an NPC config's cache block", () => {
    const files = Js5Store.open('cache').groupFiles(2, 9);
    const keyOf = (id: number) => `rs:npc_${id}`;
    const idOf = (key: string) => Number(key.slice('rs:npc_'.length));

    it('holds every 435 NPC: definition to block and back is the same definition, and the same file', () => {
        const differing: number[] = [];
        for (const [id, file] of files) {
            const definition = decodeNpcFile(id, file);
            const back = npcDefinitionFromBlock(id, JSON.parse(JSON.stringify(npcBlockFromDefinition(definition, keyOf))), idOf);
            if (!isDeepStrictEqual(back, definition) || !encodeNpcFile(back).equals(encodeNpcFile(definition))) {
                differing.push(id);
            }
        }
        expect(differing).toEqual([]);
    });

    it('names what an NPC turns into by key, and refuses one that is not an NPC', () => {
        const transforming = [...files].map(([id, file]) => decodeNpcFile(id, file)).find(npc => npc.transforms)!;
        const block = npcBlockFromDefinition(transforming, keyOf);
        expect(block.transforms!.children.every(child => child === null || child.startsWith('rs:npc_'))).toBe(true);
        expect(() =>
            npcDefinitionFromBlock(1, { transforms: { varbit: 1, varp: null, children: ['rs:nobody'] } }, () => undefined),
        ).toThrow(/turns into rs:nobody, which is not an NPC/);
        expect(() => npcBlockFromDefinition(transforming, () => undefined)).toThrow(/which has no key/);
    });
});
