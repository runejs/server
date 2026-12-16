import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ModError } from '@engine/mods/manifest';
import { loadObjectConfigurations } from './object-config';
import { ObjectRegistry } from './object-registry';

describe('object configs', () => {
    let dir: string;
    const mod = () => ({ namespace: 'pack', dir, visible: new Set(['rs', 'pack']) });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'object-mod-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("give a mod's own objects ids after the 435's, transforms naming them by key or a 435 object by number", async () => {
        writeFileSync(
            join(dir, 'objects.json'),
            JSON.stringify({
                'pack:standing_stone': { cache: { name: 'Standing stone', options: ['Read', null, null, null, null] } },
                'pack:sealed_door': {
                    cache: {
                        name: 'Door',
                        transforms: { varbit: 5, varp: null, children: ['pack:standing_stone', 'rs:object/1530', null] },
                    },
                },
            }),
        );
        const registry = new ObjectRegistry();
        const { definitions, ids } = await loadObjectConfigurations(join(dir, 'none'), registry, [mod()]);
        expect(ids['pack:standing_stone']).toBe(19122);
        expect(definitions.get(ids['pack:sealed_door'])!.transforms!.children).toEqual([19122, 1530, -1]);
        expect(registry.idOf('pack:standing_stone')).toBe(19122);
    });

    it("are refused outside the mod's namespace, without a cache block, or turning into an object that is not there", async () => {
        writeFileSync(
            join(dir, 'objects.json'),
            JSON.stringify({
                'rs:stone': { cache: { name: 'Stone' } },
                'pack:nothing': {},
                'pack:door': { cache: { transforms: { varbit: 5, varp: null, children: ['pack:missing'] } } },
            }),
        );
        const failure = await loadObjectConfigurations(join(dir, 'none'), new ObjectRegistry(), [mod()]).catch(error => error);
        expect(failure).toBeInstanceOf(ModError);
        const reasons = failure.reasons.join(' | ');
        expect(reasons).toMatch(/pack defines rs:stone in its objects/);
        expect(reasons).toMatch(/pack:nothing has no cache block/);
        expect(reasons).toMatch(/turns into pack:missing, which is not an object/);
    });
});
