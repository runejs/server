import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadItemConfigurations } from './item-config';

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
                'rs:shortbow': {
                    game_id: 841,
                    extends: 'rs:bow_base',
                    tradable: false,
                    examine: 'Short but effective.',
                    groups: ['shortbow'],
                    equipment_data: { offensive_bonuses: { speed: 4, stab: 0 } },
                },
                'rs:vial': {
                    game_id: 229,
                    examine: 'An empty glass vial.',
                    tradable: true,
                    weight: 0.015,
                    variations: [{ game_id: 227, suffix: 'water', examine: 'A glass vial containing water.', tradable: false }],
                },
            }),
        );
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('lets an item override its preset, false and zero included, and unions groups', async () => {
        const { items, itemIds, itemGroups } = await loadItemConfigurations(dir);
        const shortbow = items['rs:shortbow'];
        expect(itemIds[841]).toBe('rs:shortbow');
        expect(shortbow.tradable).toBe(false);
        expect(shortbow.equippable).toBe(true);
        expect(shortbow.equipmentData.equipmentSlot).toBe('main_hand');
        expect(shortbow.equipmentData.offensiveBonuses).toEqual({ speed: 4, stab: 0, ranged: 8 });
        expect(shortbow.groups).toEqual(['shortbow', 'equipment', 'bow']);
        expect(Object.keys(itemGroups.bow)).toEqual(['rs:shortbow']);
    });

    it('lets a variation override its base and inherit the rest', async () => {
        const { items, itemIds } = await loadItemConfigurations(dir);
        const water = items['rs:vial:water'];
        expect(itemIds[227]).toBe('rs:vial:water');
        expect(water.key).toBe('rs:vial:water');
        expect(water.gameId).toBe(227);
        expect(water.examine).toBe('A glass vial containing water.');
        expect(water.tradable).toBe(false);
        expect(water.weight).toBe(0.015);
        expect(items['rs:vial'].examine).toBe('An empty glass vial.');
    });
});
