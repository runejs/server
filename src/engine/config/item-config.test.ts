import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { headShows, loadItemConfigurations } from './item-config';
import { ItemRegistry } from './item-registry';

describe('loadItemConfigurations', () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'item-config-'));
        writeFileSync(
            join(dir, 'items.json'),
            JSON.stringify({
                presets: {
                    'rs:bow_base': {
                        tradable: true,
                        equippable: true,
                        groups: ['equipment', 'bow'],
                        equipment_data: { equipment_slot: 'main_hand', offensive_bonuses: { speed: 6, ranged: 8 } },
                    },
                },
                'rs:bank_note_template': { cache: { stackable: true, model: { inventory: 2 } } },
                'rs:shortbow': {
                    extends: 'rs:bow_base',
                    tradable: false,
                    examine: 'Short but effective.',
                    groups: ['shortbow'],
                    equipment_data: { offensive_bonuses: { speed: 4, stab: 0 } },
                    cache: { name: 'Shortbow', value: 50, inventory_options: ['Wield', null, null, null, 'Drop'], noted: true },
                },
                'rs:vial': {
                    examine: 'An empty glass vial.',
                    tradable: true,
                    weight: 0.015,
                    cache: { name: 'Vial', value: 2, colours: [[1, 2]] },
                    variations: [
                        {
                            suffix: 'water',
                            examine: 'A glass vial containing water.',
                            tradable: false,
                            cache: { name: 'Vial of water', value: 3 },
                        },
                        { suffix: 'empty_again' },
                    ],
                },
                'rs:coins': {
                    cache: {
                        name: 'Coins',
                        stackable: true,
                        stack_variants: [{ item: 'rs:coins:stack_2', amount: 2 }, null, { item: 'rs:coins:stack_5', amount: 5 }],
                    },
                },
                'rs:coins:stack_2': { cache: { model: { inventory: 10 } } },
                'rs:coins:stack_5': { cache: { model: { inventory: 11 } } },
                ___note: 'a comment key the loader skips',
            }),
        );
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('lets an item override its preset, false and zero included, and unions groups', async () => {
        const { items, itemGroups } = await loadItemConfigurations(dir, new ItemRegistry());
        const shortbow = items['rs:shortbow'];
        expect(shortbow.tradable).toBe(false);
        expect(shortbow.equippable).toBe(true);
        expect(shortbow.equipmentData.equipmentSlot).toBe('main_hand');
        expect(shortbow.equipmentData.offensiveBonuses).toEqual({ speed: 4, stab: 0, ranged: 8 });
        expect(shortbow.groups).toEqual(['shortbow', 'equipment', 'bow']);
        expect(Object.keys(itemGroups.bow)).toEqual(['rs:shortbow']);
    });

    it('takes the client-facing fields from the cache block', async () => {
        const { items } = await loadItemConfigurations(dir, new ItemRegistry());
        const shortbow = items['rs:shortbow'];
        expect(shortbow.name).toBe('Shortbow');
        expect(shortbow.value).toBe(50);
        expect(shortbow.inventoryOptions).toEqual(['Wield', null, null, null, 'Drop']);
        expect(shortbow.definition.name).toBe('Shortbow');
        expect(shortbow.definition.widgetOptions).toEqual(['Wield', null, null, null, 'Drop']);
        expect(shortbow.stackable).toBe(false);
    });

    it('gives every item, and every derived note, an id from the registry', async () => {
        const registry = new ItemRegistry();
        const { items, itemIds } = await loadItemConfigurations(dir, registry);
        expect(registry.dirty).toBe(true);
        expect(itemIds[items['rs:shortbow'].gameId]).toBe('rs:shortbow');
        expect(itemIds[items['rs:shortbow:noted'].gameId]).toBe('rs:shortbow:noted');
        const ids = Object.values(items).map(item => item.gameId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(registry.keys().sort()).toEqual(Object.keys(items).sort());
    });

    it('keeps the ids a registry already holds', async () => {
        const registry = new ItemRegistry({
            next_id: 100,
            versions: { items: 0 },
            hash: {},
            ids: { 'rs:vial': 229, 'rs:vial:water': 227 },
        });
        const { items } = await loadItemConfigurations(dir, registry);
        expect(items['rs:vial'].gameId).toBe(229);
        expect(items['rs:vial:water'].gameId).toBe(227);
        expect(items['rs:shortbow'].gameId).toBeGreaterThanOrEqual(100);
    });

    it('refuses a new key when the registry is read-only', async () => {
        await expect(loadItemConfigurations(dir, new ItemRegistry(undefined, { readonly: true }))).rejects.toThrow(/read-only/);
    });

    it('derives a note that points at its item and the template', async () => {
        const { items } = await loadItemConfigurations(dir, new ItemRegistry());
        const note = items['rs:shortbow:noted'];
        expect(note.name).toBe('Shortbow');
        expect(note.stackable).toBe(true);
        expect(note.bankNoteId).toBe(items['rs:shortbow'].gameId);
        expect(note.bankNoteTemplate).toBe(items['rs:bank_note_template'].gameId);
        expect(note.definition.bankNoteId).toBe(items['rs:shortbow'].gameId);
        expect(note.definition.name).toBeNull();
        expect(items['rs:vial:noted']).toBeUndefined();
    });

    it('lets a variation override its base and inherit the rest, but takes its cache block whole', async () => {
        const { items } = await loadItemConfigurations(dir, new ItemRegistry());
        const water = items['rs:vial:water'];
        expect(water.key).toBe('rs:vial:water');
        expect(water.examine).toBe('A glass vial containing water.');
        expect(water.tradable).toBe(false);
        expect(water.weight).toBe(0.015);
        expect(water.name).toBe('Vial of water');
        expect(water.definition.replacedColors).toBeUndefined();
        expect(items['rs:vial'].definition.replacedColors).toEqual([[1, 2]]);
        // A variation without a block of its own shares its base's.
        expect(items['rs:vial:empty_again'].name).toBe('Vial');
    });

    it('resolves stack variants to the ids of the items they name, slot by slot', async () => {
        const { items } = await loadItemConfigurations(dir, new ItemRegistry());
        const coins = items['rs:coins'];
        expect(coins.stackableIds[0]).toBe(items['rs:coins:stack_2'].gameId);
        expect(coins.stackableIds[1]).toBeUndefined();
        expect(coins.stackableIds[2]).toBe(items['rs:coins:stack_5'].gameId);
        expect(coins.stackableAmounts[2]).toBe(5);
    });

    it('fails on a reference to an item nobody configured', async () => {
        writeFileSync(
            join(dir, 'bad.json'),
            JSON.stringify({ 'rs:bad': { cache: { stack_variants: [{ item: 'rs:nothing', amount: 2 }] } } }),
        );
        await expect(loadItemConfigurations(dir, new ItemRegistry())).rejects.toThrow(/rs:bad refers to rs:nothing/);
    });

    it("lets a mod's own config add server facts to an item its import defines", async () => {
        const base = mkdtempSync(join(tmpdir(), 'items-base-'));
        const modDir = mkdtempSync(join(tmpdir(), 'items-mod-merge-'));
        try {
            writeFileSync(
                join(modDir, 'imported.json'),
                JSON.stringify({ 'gwd:bandos_boots': { cache: { name: 'Bandos boots', value: 24000 } } }),
            );
            writeFileSync(
                join(modDir, 'bandos.json'),
                JSON.stringify({ 'gwd:bandos_boots': { tradable: true, equippable: true, equipment_data: { equipment_slot: 'feet' } } }),
            );
            const mod = { namespace: 'gwd', dir: modDir, visible: new Set(['rs', 'gwd']) };
            const { items } = await loadItemConfigurations(base, new ItemRegistry(), {}, {}, [mod]);
            expect(items['gwd:bandos_boots'].name).toBe('Bandos boots');
            expect(items['gwd:bandos_boots'].equipmentData?.equipmentSlot).toBe('feet');
        } finally {
            rmSync(base, { recursive: true, force: true });
            rmSync(modDir, { recursive: true, force: true });
        }
    });
});

describe('what of the head shows under a head item', () => {
    it('is everything with nothing worn, and decided by the type', () => {
        expect(headShows(false, undefined)).toEqual({ hair: true, beard: true });
        expect(headShows(true, 'hat')).toEqual({ hair: true, beard: true });
        expect(headShows(true, 'medium_helmet')).toEqual({ hair: false, beard: true });
        expect(headShows(true, 'helmet')).toEqual({ hair: false, beard: false });
        expect(headShows(true, 'mask')).toEqual({ hair: true, beard: false });
    });

    it('reads an item of no type as a medium helmet, as before types were set', () => {
        expect(headShows(true, undefined)).toEqual(headShows(true, 'medium_helmet'));
    });
});
