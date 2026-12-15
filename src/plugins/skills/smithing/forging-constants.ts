import type { Smithable } from '@plugins/skills/smithing/forging-types';
import { gameId } from '@engine/config/item-keys';

export const anvilIds: number[] = [2782, 2783, 4306, 6150];

/**
 * Map bars and levels.
 */
export const bars: Map<number, number> = new Map<number, number>([
    [gameId('rs:bronze_bar'), 1],
    [gameId('rs:iron_bar'), 15],
    [gameId('rs:steel_bar'), 30],
    [gameId('rs:mithril_bar'), 50],
    [gameId('rs:adamantite_bar'), 70],
    [gameId('rs:runite_bar'), 85],
]);

export const smithables: Map<string, Map<string, Smithable>> = new Map<string, Map<string, Smithable>>([
    [
        'dagger',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 1,
                    experience: 12.5,
                    item: { itemId: gameId('rs:bronze_dagger'), amount: 1 },
                    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
                },
            ],
            [
                'iron',
                {
                    level: 15,
                    experience: 25,
                    item: { itemId: gameId('rs:iron_dagger'), amount: 1 },
                    ingredient: { itemId: gameId('rs:iron_bar'), amount: 1 },
                },
            ],
            [
                'steel',
                {
                    level: 30,
                    experience: 37.5,
                    item: { itemId: gameId('rs:steel_dagger'), amount: 1 },
                    ingredient: { itemId: gameId('rs:steel_bar'), amount: 1 },
                },
            ],
            [
                'mithril',
                {
                    level: 50,
                    experience: 50,
                    item: { itemId: gameId('rs:mithril_dagger'), amount: 1 },
                    ingredient: { itemId: gameId('rs:mithril_bar'), amount: 1 },
                },
            ],
            [
                'adamant',
                {
                    level: 70,
                    experience: 62.5,
                    item: { itemId: gameId('rs:adamant_dagger'), amount: 1 },
                    ingredient: { itemId: gameId('rs:adamantite_bar'), amount: 1 },
                },
            ],
            [
                'rune',
                {
                    level: 85,
                    experience: 75,
                    item: { itemId: gameId('rs:rune_dagger'), amount: 1 },
                    ingredient: { itemId: gameId('rs:runite_bar'), amount: 1 },
                },
            ],
        ]),
    ],
    [
        'axe',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 1,
                    experience: 12.5,
                    item: { itemId: gameId('rs:bronze_axe'), amount: 1 },
                    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
                },
            ],
            [
                'iron',
                {
                    level: 16,
                    experience: 25,
                    item: { itemId: gameId('rs:iron_battleaxe'), amount: 1 },
                    ingredient: { itemId: gameId('rs:iron_bar'), amount: 1 },
                },
            ],
            [
                'steel',
                {
                    level: 31,
                    experience: 37.5,
                    item: { itemId: gameId('rs:steel_battleaxe'), amount: 1 },
                    ingredient: { itemId: gameId('rs:steel_bar'), amount: 1 },
                },
            ],
            [
                'mithril',
                {
                    level: 51,
                    experience: 50,
                    item: { itemId: gameId('rs:mithril_axe'), amount: 1 },
                    ingredient: { itemId: gameId('rs:mithril_bar'), amount: 1 },
                },
            ],
            [
                'adamant',
                {
                    level: 71,
                    experience: 62.5,
                    item: { itemId: gameId('rs:adamant_axe'), amount: 1 },
                    ingredient: { itemId: gameId('rs:adamantite_bar'), amount: 1 },
                },
            ],
            [
                'rune',
                {
                    level: 86,
                    experience: 75,
                    item: { itemId: gameId('rs:rune_axe'), amount: 1 },
                    ingredient: { itemId: gameId('rs:runite_bar'), amount: 1 },
                },
            ],
        ]),
    ],
    [
        'mace',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 2,
                    experience: 12.5,
                    item: { itemId: gameId('rs:bronze_mace'), amount: 1 },
                    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
                },
            ],
            [
                'iron',
                {
                    level: 17,
                    experience: 25,
                    item: { itemId: gameId('rs:iron_mace'), amount: 1 },
                    ingredient: { itemId: gameId('rs:iron_bar'), amount: 1 },
                },
            ],
            [
                'steel',
                {
                    level: 32,
                    experience: 37.5,
                    item: { itemId: gameId('rs:steel_mace'), amount: 1 },
                    ingredient: { itemId: gameId('rs:steel_bar'), amount: 1 },
                },
            ],
            [
                'mithril',
                {
                    level: 52,
                    experience: 50,
                    item: { itemId: gameId('rs:mithril_mace'), amount: 1 },
                    ingredient: { itemId: gameId('rs:mithril_bar'), amount: 1 },
                },
            ],
            [
                'adamant',
                {
                    level: 72,
                    experience: 62.5,
                    item: { itemId: gameId('rs:adamant_mace'), amount: 1 },
                    ingredient: { itemId: gameId('rs:adamantite_bar'), amount: 1 },
                },
            ],
            [
                'rune',
                {
                    level: 87,
                    experience: 75,
                    item: { itemId: gameId('rs:rune_mace'), amount: 1 },
                    ingredient: { itemId: gameId('rs:runite_bar'), amount: 1 },
                },
            ],
        ]),
    ],
    [
        'mediumHelm',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 3,
                    experience: 12.5,
                    item: { itemId: gameId('rs:bronze_med_helm'), amount: 1 },
                    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
                },
            ],
            [
                'iron',
                {
                    level: 18,
                    experience: 25,
                    item: { itemId: gameId('rs:iron_med_helm'), amount: 1 },
                    ingredient: { itemId: gameId('rs:iron_bar'), amount: 1 },
                },
            ],
            [
                'steel',
                {
                    level: 33,
                    experience: 37.5,
                    item: { itemId: gameId('rs:steel_med_helm'), amount: 1 },
                    ingredient: { itemId: gameId('rs:steel_bar'), amount: 1 },
                },
            ],
            [
                'mithril',
                {
                    level: 53,
                    experience: 50,
                    item: { itemId: gameId('rs:mithril_med_helm'), amount: 1 },
                    ingredient: { itemId: gameId('rs:mithril_bar'), amount: 1 },
                },
            ],
            [
                'adamant',
                {
                    level: 73,
                    experience: 62.5,
                    item: { itemId: gameId('rs:adamant_med_helm'), amount: 1 },
                    ingredient: { itemId: gameId('rs:adamantite_bar'), amount: 1 },
                },
            ],
            [
                'rune',
                {
                    level: 88,
                    experience: 75,
                    item: { itemId: gameId('rs:rune_med_helm'), amount: 1 },
                    ingredient: { itemId: gameId('rs:runite_bar'), amount: 1 },
                },
            ],
        ]),
    ],
    [
        'bolts',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 3,
                    experience: 12.5,
                    item: { itemId: gameId('rs:bronze_bolt'), amount: 15 },
                    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
                },
            ],
            [
                'iron',
                {
                    level: 18,
                    experience: 25,
                    item: { itemId: gameId('rs:iron_bolt'), amount: 15 },
                    ingredient: { itemId: gameId('rs:iron_bar'), amount: 1 },
                },
            ],
            [
                'steel',
                {
                    level: 33,
                    experience: 37.5,
                    item: { itemId: gameId('rs:steel_bolt'), amount: 15 },
                    ingredient: { itemId: gameId('rs:steel_bar'), amount: 1 },
                },
            ],
            [
                'mithril',
                {
                    level: 53,
                    experience: 50,
                    item: { itemId: gameId('rs:mithril_bolt'), amount: 15 },
                    ingredient: { itemId: gameId('rs:mithril_bar'), amount: 1 },
                },
            ],
            [
                'adamant',
                {
                    level: 73,
                    experience: 62.5,
                    item: { itemId: gameId('rs:adamant_bolt'), amount: 15 },
                    ingredient: { itemId: gameId('rs:adamantite_bar'), amount: 1 },
                },
            ],
            [
                'rune',
                {
                    level: 88,
                    experience: 75,
                    item: { itemId: gameId('rs:runite_bolt'), amount: 15 },
                    ingredient: { itemId: gameId('rs:runite_bar'), amount: 1 },
                },
            ],
        ]),
    ],
    [
        'sword',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 4,
                    experience: 12.5,
                    item: { itemId: gameId('rs:bronze_sword'), amount: 1 },
                    ingredient: { itemId: gameId('rs:bronze_bar'), amount: 1 },
                },
            ],
            [
                'iron',
                {
                    level: 19,
                    experience: 25,
                    item: { itemId: gameId('rs:iron_sword'), amount: 1 },
                    ingredient: { itemId: gameId('rs:iron_bar'), amount: 1 },
                },
            ],
            [
                'steel',
                {
                    level: 34,
                    experience: 37.5,
                    item: { itemId: gameId('rs:steel_sword'), amount: 1 },
                    ingredient: { itemId: gameId('rs:steel_bar'), amount: 1 },
                },
            ],
            [
                'mithril',
                {
                    level: 54,
                    experience: 50,
                    item: { itemId: gameId('rs:mithril_sword'), amount: 1 },
                    ingredient: { itemId: gameId('rs:mithril_bar'), amount: 1 },
                },
            ],
            [
                'adamant',
                {
                    level: 74,
                    experience: 62.5,
                    item: { itemId: gameId('rs:adamant_sword'), amount: 1 },
                    ingredient: { itemId: gameId('rs:adamantite_bar'), amount: 1 },
                },
            ],
            [
                'rune',
                {
                    level: 89,
                    experience: 75,
                    item: { itemId: gameId('rs:rune_sword'), amount: 1 },
                    ingredient: { itemId: gameId('rs:runite_bar'), amount: 1 },
                },
            ],
        ]),
    ],
    [
        'dartTips',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 4,
                    experience: 12.5,
                    item: {
                        itemId: gameId('rs:bronze_dart_tip'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 19,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:iron_dart_tip'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 34,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:steel_dart_tip'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 54,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:mithril_dart_tip'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 74,
                    experience: 62.5,
                    item: {
                        itemId: gameId('rs:adamant_dart_tip'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 89,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:rune_dart_tip'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
    [
        'nails',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 4,
                    experience: 12.5,
                    item: {
                        itemId: gameId('rs:bronze_nails'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 19,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:iron_nails'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 34,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:steel_nails'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 54,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:mithril_nails'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 74,
                    experience: 62.5,
                    item: {
                        itemId: gameId('rs:adamantite_nails'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 89,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:rune_nails'),
                        amount: 10,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
    [
        'scimitar',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 5,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:bronze_scimitar'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 20,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:iron_scimitar'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 35,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:steel_scimitar'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 55,
                    experience: 100,
                    item: {
                        itemId: gameId('rs:mithril_scimitar'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 75,
                    experience: 125,
                    item: {
                        itemId: gameId('rs:adamant_scimitar'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 90,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:rune_scimitar'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 2,
                    },
                },
            ],
        ]),
    ],
    [
        'spear',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 5,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:bronze_spear'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 20,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:iron_spear'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 35,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:steel_spear'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 55,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:mithril_spear'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 75,
                    experience: 62.5,
                    item: {
                        itemId: gameId('rs:adamant_spear'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 90,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:rune_spear'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
    [
        'arrowTips',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 5,
                    experience: 12.5,
                    item: {
                        itemId: gameId('rs:bronze_arrowtips'),
                        amount: 15,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 20,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:iron_arrowtips'),
                        amount: 15,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 35,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:steel_arrowtips'),
                        amount: 15,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 55,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:mithril_arrowtips'),
                        amount: 15,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 75,
                    experience: 62.5,
                    item: {
                        itemId: gameId('rs:adamant_arrowtips'),
                        amount: 15,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 90,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:rune_arrowtips'),
                        amount: 15,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
    [
        'limbs',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 6,
                    experience: 12.5,
                    item: {
                        itemId: gameId('rs:bronze_limbs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 23,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:iron_limbs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 36,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:steel_limbs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 56,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:mithril_limbs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 76,
                    experience: 62.5,
                    item: {
                        itemId: gameId('rs:adamantite_limbs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 91,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:runite_limbs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
    [
        'longsword',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 6,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:bronze_longsword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 21,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:iron_longsword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 36,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:steel_longsword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 56,
                    experience: 100,
                    item: {
                        itemId: gameId('rs:mithril_longsword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 76,
                    experience: 125,
                    item: {
                        itemId: gameId('rs:adamant_longsword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 91,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:rune_longsword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 2,
                    },
                },
            ],
        ]),
    ],
    [
        'fullHelm',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 7,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:bronze_full_helm'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 22,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:iron_full_helm'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 37,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:steel_full_helm'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 57,
                    experience: 100,
                    item: {
                        itemId: gameId('rs:mithril_full_helm'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 77,
                    experience: 125,
                    item: {
                        itemId: gameId('rs:adamant_full_helm'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 92,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:rune_full_helm'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 2,
                    },
                },
            ],
        ]),
    ],
    [
        'knife',
        new Map<string, Smithable>([
            [
                'steel',
                {
                    level: 37,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:steel_knife'),
                        amount: 5,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 57,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:mithril_knife'),
                        amount: 5,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 77,
                    experience: 62.5,
                    item: {
                        itemId: gameId('rs:adamant_knife'),
                        amount: 5,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 1,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 92,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:rune_knife'),
                        amount: 5,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
    [
        'squareShield',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 8,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:bronze_sq_shield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 23,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:iron_sq_shield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 38,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:steel_sq_shield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 58,
                    experience: 100,
                    item: {
                        itemId: gameId('rs:mithril_sq_shield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 78,
                    experience: 125,
                    item: {
                        itemId: gameId('rs:adamant_sq_shield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 93,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:rune_sq_shield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 2,
                    },
                },
            ],
        ]),
    ],
    [
        'warhammer',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 9,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_warhammer'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 24,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_warhammer'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 39,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_warhammer'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 59,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_warhammer'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 79,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_warhammer'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 94,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_warhammer'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'battleaxe',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 9,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_battleaxe'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 24,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_battleaxe'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 39,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_battleaxe'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 59,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_battleaxe'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 79,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_battleaxe'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 94,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_battleaxe'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'chainbody',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 11,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_chainbody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 26,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_chainbody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 41,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_chainbody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 61,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_chainbody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 81,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_chainbody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 96,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_chainbody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'kiteshield',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 12,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_kiteshield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 27,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_kiteshield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 42,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_kiteshield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 62,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_kiteshield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 82,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_kiteshield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 97,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_kiteshield'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'claws',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 13,
                    experience: 25,
                    item: {
                        itemId: gameId('rs:bronze_claws'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 28,
                    experience: 50,
                    item: {
                        itemId: gameId('rs:iron_claws'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 43,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:steel_claws'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 63,
                    experience: 100,
                    item: {
                        itemId: gameId('rs:mithril_claws'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 83,
                    experience: 125,
                    item: {
                        itemId: gameId('rs:adamant_claws'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 2,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 98,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:rune_claws'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 2,
                    },
                },
            ],
        ]),
    ],
    [
        'twoHandedSword',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 14,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_2h_sword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 29,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_2h_sword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 44,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_2h_sword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 64,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_2h_sword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 84,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_2h_sword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 99,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_2h_sword'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'platelegs',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 16,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_platelegs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 31,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_platelegs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 46,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_platelegs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 66,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_platelegs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 86,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_platelegs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 99,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_platelegs'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'plateskirt',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 16,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_plateskirt'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 31,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_plateskirt'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 46,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_plateskirt'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 66,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_plateskirt'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 86,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_plateskirt'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 3,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 99,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_plateskirt'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 3,
                    },
                },
            ],
        ]),
    ],
    [
        'platebody',
        new Map<string, Smithable>([
            [
                'bronze',
                {
                    level: 16,
                    experience: 37.5,
                    item: {
                        itemId: gameId('rs:bronze_platebody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 5,
                    },
                },
            ],
            [
                'iron',
                {
                    level: 31,
                    experience: 75,
                    item: {
                        itemId: gameId('rs:iron_platebody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:iron_bar'),
                        amount: 5,
                    },
                },
            ],
            [
                'steel',
                {
                    level: 46,
                    experience: 112.5,
                    item: {
                        itemId: gameId('rs:steel_platebody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:steel_bar'),
                        amount: 5,
                    },
                },
            ],
            [
                'mithril',
                {
                    level: 66,
                    experience: 150,
                    item: {
                        itemId: gameId('rs:mithril_platebody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:mithril_bar'),
                        amount: 5,
                    },
                },
            ],
            [
                'adamant',
                {
                    level: 86,
                    experience: 187.5,
                    item: {
                        itemId: gameId('rs:adamant_platebody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:adamantite_bar'),
                        amount: 5,
                    },
                },
            ],
            [
                'rune',
                {
                    level: 99,
                    experience: 225,
                    item: {
                        itemId: gameId('rs:rune_platebody'),
                        amount: 1,
                    },
                    ingredient: {
                        itemId: gameId('rs:runite_bar'),
                        amount: 5,
                    },
                },
            ],
        ]),
    ],
    [
        'unknown',
        new Map<string, Smithable>([
            [
                'any',
                {
                    level: 1,
                    experience: 0,
                    item: {
                        itemId: -1,
                        amount: -1,
                    },
                    ingredient: {
                        itemId: gameId('rs:bronze_bar'),
                        amount: 1,
                    },
                },
            ],
        ]),
    ],
]);

/**
 * TODO (Jameskmonger) I ran a find-and-replace over this to stop TypeScript errors, recommend refactoring
 */
export const widgetItems: Map<number, Map<number, Smithable[]>> = new Map<number, Map<number, Smithable[]>>([
    [
        gameId('rs:bronze_bar'),
        new Map<number, Smithable[]>([
            [
                146,
                [
                    // Dagger, Sword, Scimitar, Longsword, 2h sword
                    smithables.get('dagger')?.get('bronze') as Smithable,
                    smithables.get('sword')?.get('bronze') as Smithable,
                    smithables.get('scimitar')?.get('bronze') as Smithable,
                    smithables.get('longsword')?.get('bronze') as Smithable,
                    smithables.get('twoHandedSword')?.get('bronze') as Smithable,
                ],
            ],
            [
                147,
                [
                    // Axe, Mace, Warhammer, Battleaxe, Claws
                    smithables.get('axe')?.get('bronze') as Smithable,
                    smithables.get('mace')?.get('bronze') as Smithable,
                    smithables.get('warhammer')?.get('bronze') as Smithable,
                    smithables.get('battleaxe')?.get('bronze') as Smithable,
                    smithables.get('claws')?.get('bronze') as Smithable,
                ],
            ],
            [
                148,
                [
                    // Chainbody, Platelegs, Plateskirt, Platebody, *Lantern*
                    smithables.get('chainbody')?.get('bronze') as Smithable,
                    smithables.get('platelegs')?.get('bronze') as Smithable,
                    smithables.get('plateskirt')?.get('bronze') as Smithable,
                    smithables.get('platebody')?.get('bronze') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                149,
                [
                    // Medium helm, Full helm, Sq shield, kite shield, Nails
                    smithables.get('mediumHelm')?.get('bronze') as Smithable,
                    smithables.get('fullHelm')?.get('bronze') as Smithable,
                    smithables.get('squareShield')?.get('bronze') as Smithable,
                    smithables.get('kiteshield')?.get('bronze') as Smithable,
                    smithables.get('nails')?.get('bronze') as Smithable,
                ],
            ],
            [
                150,
                [
                    // Dart tip, Arrowtips, Throwing knives, *Other*, *Studs*
                    smithables.get('dartTips')?.get('bronze') as Smithable,
                    smithables.get('arrowTips')?.get('bronze') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                151,
                [
                    // Bolts, Limbs, Grapple tips
                    smithables.get('bolts')?.get('bronze') as Smithable,
                    smithables.get('limbs')?.get('bronze') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
        ]),
    ],
    [
        gameId('rs:iron_bar'),
        new Map<number, Smithable[]>([
            [
                146,
                [
                    // Dagger, Sword, Scimitar, Longsword, 2h sword
                    smithables.get('dagger')?.get('iron') as Smithable,
                    smithables.get('sword')?.get('iron') as Smithable,
                    smithables.get('scimitar')?.get('iron') as Smithable,
                    smithables.get('longsword')?.get('iron') as Smithable,
                    smithables.get('twoHandedSword')?.get('iron') as Smithable,
                ],
            ],
            [
                147,
                [
                    // Axe, Mace, Warhammer, Battleaxe, Claws
                    smithables.get('axe')?.get('iron') as Smithable,
                    smithables.get('mace')?.get('iron') as Smithable,
                    smithables.get('warhammer')?.get('iron') as Smithable,
                    smithables.get('battleaxe')?.get('iron') as Smithable,
                    smithables.get('claws')?.get('iron') as Smithable,
                ],
            ],
            [
                148,
                [
                    // Chainbody, Platelegs, Plateskirt, Platebody, *Lantern*
                    smithables.get('chainbody')?.get('iron') as Smithable,
                    smithables.get('platelegs')?.get('iron') as Smithable,
                    smithables.get('plateskirt')?.get('iron') as Smithable,
                    smithables.get('platebody')?.get('iron') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                149,
                [
                    // Medium helm, Full helm, Sq shield, kite shield, Nails
                    smithables.get('mediumHelm')?.get('iron') as Smithable,
                    smithables.get('fullHelm')?.get('iron') as Smithable,
                    smithables.get('squareShield')?.get('iron') as Smithable,
                    smithables.get('kiteshield')?.get('iron') as Smithable,
                    smithables.get('nails')?.get('iron') as Smithable,
                ],
            ],
            [
                150,
                [
                    // Dart tip, Arrowtips, Throwing knives, *Other*, *Studs*
                    smithables.get('dartTips')?.get('iron') as Smithable,
                    smithables.get('arrowTips')?.get('iron') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                151,
                [
                    // Bolts, Limbs, Grapple tips
                    smithables.get('bolts')?.get('iron') as Smithable,
                    smithables.get('limbs')?.get('iron') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
        ]),
    ],
    [
        gameId('rs:steel_bar'),
        new Map<number, Smithable[]>([
            [
                146,
                [
                    // Dagger, Sword, Scimitar, Longsword, 2h sword
                    smithables.get('dagger')?.get('steel') as Smithable,
                    smithables.get('sword')?.get('steel') as Smithable,
                    smithables.get('scimitar')?.get('steel') as Smithable,
                    smithables.get('longsword')?.get('steel') as Smithable,
                    smithables.get('twoHandedSword')?.get('steel') as Smithable,
                ],
            ],
            [
                147,
                [
                    // Axe, Mace, Warhammer, Battleaxe, Claws
                    smithables.get('axe')?.get('steel') as Smithable,
                    smithables.get('mace')?.get('steel') as Smithable,
                    smithables.get('warhammer')?.get('steel') as Smithable,
                    smithables.get('battleaxe')?.get('steel') as Smithable,
                    smithables.get('claws')?.get('steel') as Smithable,
                ],
            ],
            [
                148,
                [
                    // Chainbody, Platelegs, Plateskirt, Platebody, *Lantern*
                    smithables.get('chainbody')?.get('steel') as Smithable,
                    smithables.get('platelegs')?.get('steel') as Smithable,
                    smithables.get('plateskirt')?.get('steel') as Smithable,
                    smithables.get('platebody')?.get('steel') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                149,
                [
                    // Medium helm, Full helm, Sq shield, kite shield, Nails
                    smithables.get('mediumHelm')?.get('steel') as Smithable,
                    smithables.get('fullHelm')?.get('steel') as Smithable,
                    smithables.get('squareShield')?.get('steel') as Smithable,
                    smithables.get('kiteshield')?.get('steel') as Smithable,
                    smithables.get('nails')?.get('steel') as Smithable,
                ],
            ],
            [
                150,
                [
                    // Dart tip, Arrowtips, Throwing knives, *Other*, *Studs*
                    smithables.get('dartTips')?.get('steel') as Smithable,
                    smithables.get('arrowTips')?.get('steel') as Smithable,
                    smithables.get('knife')?.get('steel') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                151,
                [
                    // Bolts, Limbs, Grapple tips
                    smithables.get('bolts')?.get('steel') as Smithable,
                    smithables.get('limbs')?.get('steel') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
        ]),
    ],
    [
        gameId('rs:mithril_bar'),
        new Map<number, Smithable[]>([
            [
                146,
                [
                    // Dagger, Sword, Scimitar, Longsword, 2h sword
                    smithables.get('dagger')?.get('mithril') as Smithable,
                    smithables.get('sword')?.get('mithril') as Smithable,
                    smithables.get('scimitar')?.get('mithril') as Smithable,
                    smithables.get('longsword')?.get('mithril') as Smithable,
                    smithables.get('twoHandedSword')?.get('mithril') as Smithable,
                ],
            ],
            [
                147,
                [
                    // Axe, Mace, Warhammer, Battleaxe, Claws
                    smithables.get('axe')?.get('mithril') as Smithable,
                    smithables.get('mace')?.get('mithril') as Smithable,
                    smithables.get('warhammer')?.get('mithril') as Smithable,
                    smithables.get('battleaxe')?.get('mithril') as Smithable,
                    smithables.get('claws')?.get('mithril') as Smithable,
                ],
            ],
            [
                148,
                [
                    // Chainbody, Platelegs, Plateskirt, Platebody, *Lantern*
                    smithables.get('chainbody')?.get('mithril') as Smithable,
                    smithables.get('platelegs')?.get('mithril') as Smithable,
                    smithables.get('plateskirt')?.get('mithril') as Smithable,
                    smithables.get('platebody')?.get('mithril') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                149,
                [
                    // Medium helm, Full helm, Sq shield, kite shield, Nails
                    smithables.get('mediumHelm')?.get('mithril') as Smithable,
                    smithables.get('fullHelm')?.get('mithril') as Smithable,
                    smithables.get('squareShield')?.get('mithril') as Smithable,
                    smithables.get('kiteshield')?.get('mithril') as Smithable,
                    smithables.get('nails')?.get('mithril') as Smithable,
                ],
            ],
            [
                150,
                [
                    // Dart tip, Arrowtips, Throwing knives, *Other*, *Studs*
                    smithables.get('dartTips')?.get('mithril') as Smithable,
                    smithables.get('arrowTips')?.get('mithril') as Smithable,
                    smithables.get('knife')?.get('mithril') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                151,
                [
                    // Bolts, Limbs, Grapple tips
                    smithables.get('bolts')?.get('mithril') as Smithable,
                    smithables.get('limbs')?.get('mithril') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
        ]),
    ],
    [
        gameId('rs:adamantite_bar'),
        new Map<number, Smithable[]>([
            [
                146,
                [
                    // Dagger, Sword, Scimitar, Longsword, 2h sword
                    smithables.get('dagger')?.get('adamant') as Smithable,
                    smithables.get('sword')?.get('adamant') as Smithable,
                    smithables.get('scimitar')?.get('adamant') as Smithable,
                    smithables.get('longsword')?.get('adamant') as Smithable,
                    smithables.get('twoHandedSword')?.get('adamant') as Smithable,
                ],
            ],
            [
                147,
                [
                    // Axe, Mace, Warhammer, Battleaxe, Claws
                    smithables.get('axe')?.get('adamant') as Smithable,
                    smithables.get('mace')?.get('adamant') as Smithable,
                    smithables.get('warhammer')?.get('adamant') as Smithable,
                    smithables.get('battleaxe')?.get('adamant') as Smithable,
                    smithables.get('claws')?.get('adamant') as Smithable,
                ],
            ],
            [
                148,
                [
                    // Chainbody, Platelegs, Plateskirt, Platebody, *Lantern*
                    smithables.get('chainbody')?.get('adamant') as Smithable,
                    smithables.get('platelegs')?.get('adamant') as Smithable,
                    smithables.get('plateskirt')?.get('adamant') as Smithable,
                    smithables.get('platebody')?.get('adamant') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                149,
                [
                    // Medium helm, Full helm, Sq shield, kite shield, Nails
                    smithables.get('mediumHelm')?.get('adamant') as Smithable,
                    smithables.get('fullHelm')?.get('adamant') as Smithable,
                    smithables.get('squareShield')?.get('adamant') as Smithable,
                    smithables.get('kiteshield')?.get('adamant') as Smithable,
                    smithables.get('nails')?.get('adamant') as Smithable,
                ],
            ],
            [
                150,
                [
                    // Dart tip, Arrowtips, Throwing knives, *Other*, *Studs*
                    smithables.get('dartTips')?.get('adamant') as Smithable,
                    smithables.get('arrowTips')?.get('adamant') as Smithable,
                    smithables.get('knife')?.get('adamant') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                151,
                [
                    // Bolts, Limbs, Grapple tips
                    smithables.get('bolts')?.get('adamant') as Smithable,
                    smithables.get('limbs')?.get('adamant') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
        ]),
    ],
    [
        gameId('rs:runite_bar'),
        new Map<number, Smithable[]>([
            [
                146,
                [
                    // Dagger, Sword, Scimitar, Longsword, 2h sword
                    smithables.get('dagger')?.get('rune') as Smithable,
                    smithables.get('sword')?.get('rune') as Smithable,
                    smithables.get('scimitar')?.get('rune') as Smithable,
                    smithables.get('longsword')?.get('rune') as Smithable,
                    smithables.get('twoHandedSword')?.get('rune') as Smithable,
                ],
            ],
            [
                147,
                [
                    // Axe, Mace, Warhammer, Battleaxe, Claws
                    smithables.get('axe')?.get('rune') as Smithable,
                    smithables.get('mace')?.get('rune') as Smithable,
                    smithables.get('warhammer')?.get('rune') as Smithable,
                    smithables.get('battleaxe')?.get('rune') as Smithable,
                    smithables.get('claws')?.get('rune') as Smithable,
                ],
            ],
            [
                148,
                [
                    // Chainbody, Platelegs, Plateskirt, Platebody, *Lantern*
                    smithables.get('chainbody')?.get('rune') as Smithable,
                    smithables.get('platelegs')?.get('rune') as Smithable,
                    smithables.get('plateskirt')?.get('rune') as Smithable,
                    smithables.get('platebody')?.get('rune') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                149,
                [
                    // Medium helm, Full helm, Sq shield, kite shield, Nails
                    smithables.get('mediumHelm')?.get('rune') as Smithable,
                    smithables.get('fullHelm')?.get('rune') as Smithable,
                    smithables.get('squareShield')?.get('rune') as Smithable,
                    smithables.get('kiteshield')?.get('rune') as Smithable,
                    smithables.get('nails')?.get('rune') as Smithable,
                ],
            ],
            [
                150,
                [
                    // Dart tip, Arrowtips, Throwing knives, *Other*, *Studs*
                    smithables.get('dartTips')?.get('rune') as Smithable,
                    smithables.get('arrowTips')?.get('rune') as Smithable,
                    smithables.get('knife')?.get('rune') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
            [
                151,
                [
                    // Bolts, Limbs, Grapple tips
                    smithables.get('bolts')?.get('rune') as Smithable,
                    smithables.get('limbs')?.get('rune') as Smithable,
                    smithables.get('unknown')?.get('any') as Smithable,
                ],
            ],
        ]),
    ],
]);
