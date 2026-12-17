import { join } from 'path';
import { decodeItemFile } from '@engine/cache/item-codec';
import { decodeNpcFile } from '@engine/cache/npc-codec';
import { modelProblem } from '@engine/cache/model-check';
import { decodeObjectFile } from '@engine/cache/object-codec';
import { type DefinitionKind, translateDefinition, translateSpotAnim } from './osrs26';
import { decodeSpotAnimFile } from '@engine/cache/spotanim-codec';
import { CONFIG, SourceCache } from './source';

const sourceDir = process.env.RUNEJS_IMPORT_SOURCE;
const describeWithSource = sourceDir ? describe : describe.skip;

describe('the OSRS 26 translation', () => {
    it("keeps the 435's opcodes, cuts a transform's default, and drops what the 435 lacks", () => {
        // name "Ork", models [1, 2], params, an NPC transform 118 with default 7, then the end
        const npc = Buffer.from([
            2, 0x4f, 0x72, 0x6b, 0, 1, 2, 0, 1, 0, 2, 249, 1, 0, 0, 0, 1, 0, 0, 0, 5, 118, 0, 9, 255, 255, 0, 7, 1, 0, 3, 0, 4, 0,
        ]);
        const { file, dropped } = translateDefinition('npc', 1, npc);
        expect(dropped).toEqual([249, 118]);
        const decoded = decodeNpcFile(1, file);
        expect(decoded.name).toBe('Ork');
        expect(decoded.models).toEqual([1, 2]);
        expect(decoded.transforms).toEqual({ varbit: 9, varp: -1, children: [3, 4] });
        expect(() => translateDefinition('npc', 2, Buffer.from([200, 0]))).toThrow(/npc 2 has opcode 200/);
    });
});

describeWithSource('every OSRS 26 definition', () => {
    const source = () => new SourceCache(join(sourceDir!, 'disk', 'cache'), join(sourceDir!, 'keys.json'), 'openrs2:352');
    const decoders: Record<DefinitionKind, [number, (id: number, file: Buffer) => unknown]> = {
        npc: [CONFIG.npcs, decodeNpcFile],
        object: [CONFIG.objects, decodeObjectFile],
        item: [CONFIG.items, decodeItemFile],
    };

    it.each(Object.keys(decoders) as DefinitionKind[])('translates every %s and decodes it with our codec', kind => {
        const cache = source();
        const [group, decode] = decoders[kind];
        const failing: string[] = [];
        for (const [id, data] of cache.config(group)) {
            try {
                decode(id, translateDefinition(kind, id, data).file);
            } catch (error) {
                failing.push(`${id}: ${(error as Error).message}`);
            }
        }
        expect(failing.slice(0, 5)).toEqual([]);
    });

    it('has every model but one in the layout the 435 client reads', () => {
        const cache = source();
        const failing: string[] = [];
        for (const id of cache.store.referenceTable(7).groups.keys()) {
            const problem = modelProblem(cache.single(7, id)!);
            if (problem) failing.push(`${id}: ${problem}`);
        }
        // One of OSRS 26's models is already in the newer layout: importing it is refused, naming it
        expect(failing).toEqual(['28037: a newer model layout (it ends in FF FF), which the 435 client cannot read']);
    });

    it('translates every spot anim and decodes it with our codec', () => {
        const cache = source();
        const failing: string[] = [];
        for (const [id, data] of cache.config(CONFIG.spotanims)) {
            try {
                decodeSpotAnimFile(id, translateSpotAnim(id, data));
            } catch (error) {
                failing.push(`${id}: ${(error as Error).message}`);
            }
        }
        expect(cache.config(CONFIG.spotanims).size).toBe(1230);
        expect(failing.slice(0, 5)).toEqual([]);
    });
});
