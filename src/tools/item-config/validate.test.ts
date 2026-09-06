import type { CacheLookup, CombatStyles, ConfiguredEntry, ScanResult } from './types';
import { validateScan } from './validate';

const cache: CacheLookup = { get: id => (id < 1000 ? { gameId: id, name: `Item ${id}`, value: 1 } : null) };

const combatStyles: CombatStyles = {
    dagger: {
        styles: [
            { name: 'Stab', animation: 'stab' },
            { name: 'Lunge', animation: 'stab' },
            { name: 'Slash', animation: 'slash' },
            { name: 'Block', animation: 'stab' },
        ],
    },
};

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
                    game_id: 1,
                    equippable: true,
                    equipment_data: {
                        equipment_slot: 'main_hand',
                        equipment_type: 'one_handed',
                        requirements: { skills: { attack: 1 } },
                        weapon_info: { style: 'dagger', animations: { attack: { stab: 400, slash: 451 }, block: 397 } },
                    },
                }),
            ]),
            cache,
            combatStyles,
        );
        expect(result).toEqual([]);
    });

    it('reports a game id claimed by two keys, on both of them', () => {
        const result = validateScan(
            scan([item('rs:a', 'a.json', { game_id: 52 }), item('rs:b', 'b.json', { game_id: 52 })]),
            cache,
            combatStyles,
        );
        expect(result).toHaveLength(2);
        expect(result.map(finding => finding.key).sort()).toEqual(['rs:a', 'rs:b']);
        expect(result[0].message).toMatch(/claimed by 2 keys/);
    });

    it('reports a key defined in two files and counts variations as id owners', () => {
        const result = validateScan(
            scan([
                item('rs:bolt', 'bolts.json', { game_id: 1 }),
                item('rs:bolt', 'more-bolts.json', { game_id: 2 }),
                item('rs:tiara', 'tiaras.json', { variations: [{ suffix: 'air', game_id: 1 }] as never }),
            ]),
            cache,
            combatStyles,
        );
        expect(messages(result)).toContainEqual(expect.stringMatching(/Also defined in bolts.json/));
        expect(result.find(finding => finding.key === 'rs:tiara:air')?.message).toMatch(/Game id 1 is claimed/);
    });

    it('reports ids missing from the cache, unknown presets and unknown enum values', () => {
        const result = validateScan(
            scan([
                item('rs:x', 'x.json', {
                    game_id: 5000,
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
            cache,
            combatStyles,
        );
        expect(messages(result)).toEqual([
            'Game id 5000 is not in the cache, or has no name there.',
            'Extends rs:nothing, which no presets block defines.',
            'Unknown equipment_slot "shield".',
            'Unknown equipment_type "cape".',
            'Requirement names unknown skill "runecraft".',
            'Weapon style "sword" is not in combat-styles.json.',
        ]);
    });

    it('checks animation keys against the style table', () => {
        const result = validateScan(
            scan([
                item('rs:d', 'd.json', {
                    game_id: 2,
                    equipment_data: {
                        equipment_slot: 'main_hand',
                        weapon_info: { style: 'dagger', animations: { attack: { crush: 1 } } as never },
                    },
                }),
            ]),
            cache,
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
                    item('rs:ok', 'x.json', { game_id: 1, equippable: true, extends: 'rs:base' }),
                    item('rs:bare', 'x.json', { game_id: 2, equippable: true }),
                ],
                presets,
            ),
            cache,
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
                        game_id: 1,
                        extends: 'rs:bow_base',
                        // The slot comes from the preset; the type still requires it on the item, so the cast.
                        equipment_data: { weapon_info: { attack_range: 7 } } as never,
                    }),
                    item('rs:styleless', 'bows.json', {
                        game_id: 2,
                        equipment_data: { equipment_slot: 'main_hand', weapon_info: {} as never },
                    }),
                ],
                presets,
            ),
            cache,
            combatStyles,
        );
        expect(messages(result)).toEqual(['weapon_info without a style, on the item or a preset.']);
    });

    it('surfaces scan problems and the 2h slot', () => {
        const result = validateScan(
            scan(
                [item('rs:big', 'x.json', { game_id: 1, equipment_data: { equipment_slot: '2h' } })],
                [],
                [{ file: 'EQUIPMENT.md', message: 'Not JSON.' }],
            ),
            cache,
            combatStyles,
        );
        expect(result[0]).toEqual({ level: 'error', file: 'EQUIPMENT.md', key: undefined, message: 'Not JSON.' });
        expect(result[1].message).toMatch(/Slot 2h has no equipment index/);
    });
});
