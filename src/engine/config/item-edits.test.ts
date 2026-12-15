import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildCache } from '@engine/cache/build-cache';
import { encodeItemFile } from '@engine/cache/item-codec';
import { Js5Store } from '@engine/cache/js5';
import { ConfigFolder } from '../../tools/item-config/sources';
import { foldEdits } from '../../tools/item-config/fold-edits';
import { type ItemDetails, loadItemConfigurations } from './item-config';
import { type ItemEdit, ItemEdits, editProblems, overlayConfig } from './item-edits';
import { ItemRegistry } from './item-registry';

const registry = () => new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')), { readonly: true });

describe('live edits to static items', () => {
    let items: Record<string, ItemDetails>;
    const DAGGER_EDIT: ItemEdit = {
        examine: 'Short, pointy, and newly polished.',
        cache: { name: 'Polished dagger', colours: [[61, 5652]], inventory_options: [null, 'Wield', 'Polish', null, 'Drop'] },
        equipment_data: { offensive_bonuses: { stab: 9 } },
    };

    beforeAll(async () => {
        ({ items } = await loadItemConfigurations('data/config/items', registry()));
    });

    it('lay over the config: objects field by field, arrays and values replaced', () => {
        expect(overlayConfig({ a: 1, b: { c: 2, d: [1, 2] } }, { b: { d: [3] }, e: 4 })).toEqual({ a: 1, b: { c: 2, d: [3] }, e: 4 });
    });

    it('change the item as loaded, and nothing else', async () => {
        const { items: edited } = await loadItemConfigurations('data/config/items', registry(), { 'rs:bronze_dagger': DAGGER_EDIT });
        const dagger = edited['rs:bronze_dagger'];
        expect(dagger.gameId).toBe(items['rs:bronze_dagger'].gameId);
        expect(dagger.name).toBe('Polished dagger');
        expect(dagger.examine).toBe('Short, pointy, and newly polished.');
        expect(dagger.inventoryOptions).toEqual([null, 'Wield', 'Polish', null, 'Drop']);
        expect(dagger.equipmentData.offensiveBonuses?.stab).toBe(9);
        expect(dagger.equipmentData.offensiveBonuses?.slash).toBe(items['rs:bronze_dagger'].equipmentData.offensiveBonuses?.slash);
        expect(JSON.stringify(edited['rs:iron_dagger'])).toBe(JSON.stringify(items['rs:iron_dagger']));
    });

    it('are refused for what cannot change live, with the reason', () => {
        const problems = (key: string, edit: ItemEdit) => editProblems(key, edit, items, 70000).join(' | ');
        expect(problems('dq:x/y', {})).toMatch(/not a static item/);
        expect(problems('rs:bronze_dagger:noted', {})).toMatch(/made from another item/);
        expect(problems('rs:no_such_thing', {})).toMatch(/not an item/);
        expect(problems('rs:bronze_dagger', { cache: { noted: false } } as never)).toMatch(/noting/);
        expect(problems('rs:bronze_dagger', { cache: { stackable: true } } as never)).toMatch(/stacks/);
        expect(problems('rs:bronze_dagger', { cache: { textures: [[1, 2]] } } as never)).toMatch(/no texture swap/);
        expect(problems('rs:bronze_dagger', { cache: { name: '' } })).toMatch(/1 to 40/);
        expect(problems('rs:bronze_dagger', { cache: { model: { inventory: 99999 } } })).toMatch(/model 99999/);
        expect(problems('rs:bronze_dagger', { equipment_data: { equipment_slot: 'head' } })).toMatch(/slot cannot change/);
        expect(problems('rs:bronze_dagger', { metadata: {} } as never)).toMatch(/cannot be edited live/);
        expect(problems('rs:bronze_dagger', DAGGER_EDIT)).toBe('');
    });

    it('are kept in their file, field over field, and can be taken back', () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-edits-'));
        try {
            const path = join(dir, 'item-edits.json');
            const edits = ItemEdits.load(path);
            edits.set('rs:bronze_dagger', { examine: 'First.' });
            edits.set('rs:bronze_dagger', { weight: 2 });
            expect(ItemEdits.load(path).all()).toEqual({ 'rs:bronze_dagger': { examine: 'First.', weight: 2 } });
            expect(edits.remove('rs:bronze_dagger')).toBe(true);
            expect(ItemEdits.load(path).all()).toEqual({});
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('send what the next build encodes once folded into the files: the same bytes', async () => {
        const { items: edited } = await loadItemConfigurations('data/config/items', registry(), { 'rs:bronze_dagger': DAGGER_EDIT });
        const sent = encodeItemFile(edited['rs:bronze_dagger'].definition);

        const dir = mkdtempSync(join(tmpdir(), 'runejs-fold-'));
        try {
            cpSync('data/config/items', join(dir, 'items'), { recursive: true });
            const editsPath = join(dir, 'item-edits.json');
            writeFileSync(editsPath, JSON.stringify({ 'rs:bronze_dagger': DAGGER_EDIT }));
            expect(foldEdits(new ConfigFolder(join(dir, 'items')), editsPath).folded).toEqual(['rs:bronze_dagger']);
            expect(JSON.parse(readFileSync(editsPath, 'utf8'))).toEqual({});

            const folded = new ItemRegistry(JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')));
            const { items: rebuilt } = await loadItemConfigurations(join(dir, 'items'), folded);
            buildCache({ sourceCacheDir: 'cache', builtCacheDir: join(dir, 'build'), items: rebuilt, registry: folded });
            const built = Js5Store.open(join(dir, 'build')).groupFiles(2, 10).get(rebuilt['rs:bronze_dagger'].gameId)!;
            expect(built.equals(sent)).toBe(true);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
