import type { CombatStyles, ConfiguredEntry, ScanResult } from './types';
import { isFoldedNamespaceKey, validateScan } from './validate';

const registry = { has: (key: string) => key !== 'rs:new' };

const combatStyles: CombatStyles = {
    dagger: {
        styles: [
            { name: 'Stab', animation: 'stab' },
            { name: 'Lunge', animation: 'stab' },
            { name: 'Slash', animation: 'slash' },
            { name: 'Block', animation: 'stab' },
        ],
    },
    magical_staff: {
        styles: [
            { name: 'Bash', animation: 'crush' },
            { name: 'Spell', animation: 'cast' },
        ],
    },
};

const cache = { name: 'Thing', value: 1 };

const item = (key: string, file: string, config: ConfiguredEntry['config']): ConfiguredEntry => ({ key, file, config, preset: false });
const scan = (items: ConfiguredEntry[], presets: ConfiguredEntry[] = [], problems: ScanResult['problems'] = []): ScanResult => ({
    items,
    presets,
    problems,
});

const messages = (result: ReturnType<typeof validateScan>) => result.map(finding => finding.message);

describe('validateScan', () => {
    it('passes a well-formed weapon', () => {
        const result = validateScan(
            scan([
                item('rs:iron_dagger', 'equipment/daggers.json', {
                    cache,
                    equippable: true,
                    equipment_data: {
                        equipment_slot: 'main_hand',
                        equipment_type: 'one_handed',
                        requirements: { skills: { attack: 1 } },
                        weapon_info: { style: 'dagger', animations: { attack: { stab: 400, slash: 451 }, block: 397 } },
                    },
                }),
            ]),
            registry,
            combatStyles,
        );
        expect(result).toEqual([]);
    });

    it('reports a key defined in two files, and a key with a bad shape', () => {
        const result = validateScan(
            scan([
                item('rs:bolt', 'bolts.json', { cache }),
                item('rs:bolt', 'more-bolts.json', { cache }),
                item('rs:Bad', 'x.json', { cache }),
            ]),
            registry,
            combatStyles,
        );
        expect(messages(result)).toContainEqual(expect.stringMatching(/Also defined in bolts.json/));
        expect(messages(result)).toContainEqual(expect.stringMatching(/snake case/));
        expect(messages(result)).toHaveLength(2);
    });

    it('accepts :suffix segments in keys', () => {
        const result = validateScan(scan([item('rs:coins:stack_2', 'x.json', { cache })]), registry, combatStyles);
        expect(result).toEqual([]);
    });

    it('requires a cache block on every item, or on its variations', () => {
        const result = validateScan(
            scan([
                item('rs:bare', 'x.json', { examine: 'nothing to see' }),
                item('rs:pie', 'x.json', { variations: [{ suffix: 'whole', cache }, { suffix: 'half' }] }),
                item('rs:vial', 'x.json', { cache, variations: [{ suffix: 'water' }] }),
            ]),
            registry,
            combatStyles,
        );
        expect(result).toEqual([
            { level: 'error', file: 'x.json', key: 'rs:bare', message: expect.stringMatching(/No cache block and no variations/) },
            { level: 'error', file: 'x.json', key: 'rs:pie:half', message: expect.stringMatching(/Variation without a cache block/) },
        ]);
    });

    it('checks the cache block: option slots, "Hidden", stack variants, notes and the registry', () => {
        const result = validateScan(
            scan([
                item('rs:new', 'x.json', {
                    cache: {
                        ...cache,
                        inventory_options: ['Wield', 'Hidden', null, null, 'Drop', 'Extra'],
                        ground_options: [null, null, 'Take', null, null],
                        noted: true,
                        stack_variants: [{ item: 'rs:nothing', amount: 2 }],
                    },
                }),
            ]),
            registry,
            combatStyles,
        );
        expect(messages(result)).toEqual([
            'Not in the item registry yet; the next server boot assigns it an id and saves the registry.',
            'inventory_options has 6 slots; the client has five.',
            'inventory_options spells a slot "Hidden"; write null for an empty slot.',
            'Can be noted, but rs:bank_note_template is not a configured item.',
            'stack_variants names rs:nothing, which no file configures.',
        ]);
    });

    it('lets a note and stack variants name items other files configure', () => {
        const result = validateScan(
            scan([
                item('rs:bank_note_template', 'imported/0500-0999.json', { cache: { stackable: true } }),
                item('rs:coins', 'currency.json', {
                    cache: { ...cache, noted: true, stack_variants: [{ item: 'rs:coins:stack_2', amount: 2 }] },
                }),
                item('rs:coins:stack_2', 'currency.json', { cache: { model: { inventory: 1 } } }),
            ]),
            registry,
            combatStyles,
        );
        expect(result).toEqual([]);
    });

    it('refuses a cache block on a preset', () => {
        const presets = [{ key: 'rs:base', file: 'x.json', preset: true, config: { cache } }];
        const result = validateScan(scan([], presets), registry, combatStyles);
        expect(messages(result)).toEqual(['A preset cannot carry a cache block; blocks are atomic and belong on the item.']);
    });

    it('reports unknown presets and unknown enum values', () => {
        const result = validateScan(
            scan([
                item('rs:x', 'x.json', {
                    cache,
                    extends: 'rs:nothing',
                    equippable: true,
                    equipment_data: {
                        equipment_slot: 'shield' as never,
                        equipment_type: 'cape' as never,
                        requirements: { skills: { runecraft: 1 } },
                        weapon_info: { style: 'sword' as never },
                    },
                }),
            ]),
            registry,
            combatStyles,
        );
        expect(messages(result)).toEqual([
            'Extends rs:nothing, which no presets block defines.',
            'Unknown equipment_slot "shield".',
            'Unknown equipment_type "cape".',
            'Requirement names unknown skill "runecraft".',
            'Weapon style "sword" is not in combat-styles.json.',
        ]);
    });

    it("does not ask a staff for a cast animation: the spellbook's plays", () => {
        const result = validateScan(
            scan([
                item('rs:s', 's.json', {
                    cache,
                    equipment_data: {
                        equipment_slot: 'main_hand',
                        weapon_info: { style: 'magical_staff', animations: { attack: { crush: 419 }, block: 420 } as never },
                    },
                }),
            ]),
            registry,
            combatStyles,
        );
        expect(messages(result)).toEqual([]);
    });

    it('checks animation keys against the style table', () => {
        const result = validateScan(
            scan([
                item('rs:d', 'd.json', {
                    cache,
                    equipment_data: {
                        equipment_slot: 'main_hand',
                        weapon_info: { style: 'dagger', animations: { attack: { crush: 1 } } as never },
                    },
                }),
            ]),
            registry,
            combatStyles,
        );
        expect(messages(result)).toEqual([
            'Animation key "crush" is not one the dagger style table uses (stab, slash).',
            'The dagger style table also needs attack animations for: stab, slash.',
            'No block animation.',
        ]);
    });

    it('accepts equippable items whose preset carries the equipment data, and flags those with none', () => {
        const presets = [{ key: 'rs:base', file: 'x.json', preset: true, config: { equipment_data: { equipment_slot: 'legs' as const } } }];
        const result = validateScan(
            scan(
                [
                    item('rs:ok', 'x.json', { cache, equippable: true, extends: 'rs:base' }),
                    item('rs:bare', 'x.json', { cache, equippable: true }),
                ],
                presets,
            ),
            registry,
            combatStyles,
        );
        expect(result).toEqual([
            {
                level: 'warning',
                file: 'x.json',
                key: 'rs:bare',
                message: 'Equippable without equipment_data; equipping it puts it in no slot.',
            },
        ]);
    });

    it('judges equipment as the item merged over its preset', () => {
        const presets = [
            {
                key: 'rs:bow_base',
                file: 'bows.json',
                preset: true,
                config: {
                    equippable: true,
                    equipment_data: {
                        equipment_slot: 'main_hand' as const,
                        weapon_info: { style: 'dagger' as const, animations: { attack: { stab: 1, slash: 2 }, block: 3 } },
                    },
                },
            },
        ];
        const result = validateScan(
            scan(
                [
                    item('rs:bow', 'bows.json', {
                        cache,
                        extends: 'rs:bow_base',
                        // The slot comes from the preset; the type still requires it on the item, so the cast.
                        equipment_data: { weapon_info: { attack_range: 7 } } as never,
                    }),
                    item('rs:styleless', 'bows.json', {
                        cache,
                        equipment_data: { equipment_slot: 'main_hand', weapon_info: {} as never },
                    }),
                ],
                presets,
            ),
            registry,
            combatStyles,
        );
        expect(messages(result)).toEqual(['weapon_info without a style, on the item or a preset.']);
    });

    it('surfaces scan problems and the 2h slot', () => {
        const result = validateScan(
            scan(
                [item('rs:big', 'x.json', { cache, equipment_data: { equipment_slot: '2h' } })],
                [],
                [{ file: 'EQUIPMENT.md', message: 'Not JSON.' }],
            ),
            registry,
            combatStyles,
        );
        expect(result[0]).toEqual({ level: 'error', file: 'EQUIPMENT.md', key: undefined, message: 'Not JSON.' });
        expect(result[1].message).toMatch(/Slot 2h has no equipment index/);
    });
});

describe('keys of items added live, once folded', () => {
    it("are <namespace>: keys in their namespace's own file, and nowhere else", () => {
        expect(isFoldedNamespaceKey('promises:hennings_whip', 'added/promises.json')).toBe(true);
        expect(isFoldedNamespaceKey('promises:hennings_whip:noted', 'added/promises.json')).toBe(true);
        expect(isFoldedNamespaceKey('promises:hennings_whip', 'equipment/whips.json')).toBe(false);
        expect(isFoldedNamespaceKey('promises:hennings_whip', 'added/other.json')).toBe(false);
        expect(isFoldedNamespaceKey('dq:hennings_whip', 'added/dq.json')).toBe(false);
        expect(isFoldedNamespaceKey('rs:hennings_whip', 'added/rs.json')).toBe(false);
    });
});
