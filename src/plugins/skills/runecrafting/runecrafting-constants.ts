/**
 * @Author NickNick
 */
/*
    RUNECRAFTING Tiara Configs
    Air - config 491 1
    Mind - config 491 2
    Water - config 491 4
    Earth - config 491 8
    Fire - config 491 16
    Body - config 491 32
    Cosmic - config 491 64
    Chaos - config 491 128
    Nature - config 491 256
    Law - config 491 512
    Death - config 491 1024
 */

import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type {
    RunecraftingAltar,
    RunecraftingCombinationRune,
    RunecraftingRune,
    RunecraftingTalisman,
    RunecraftingTiara,
} from '@plugins/skills/runecrafting/runecrafting-types';

export const tiaras: Map<string, RunecraftingTiara> = new Map<string, RunecraftingTiara>([
    [
        'air',
        {
            id: gameId('rs:air_tiara'),
            config: 1,
            level: 1,
            xp: 25.0,
            recipe: { ingredients: [gameId('rs:air_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'mind',
        {
            id: gameId('rs:mind_tiara'),
            config: 2,
            level: 1,
            xp: 27.5,
            recipe: { ingredients: [gameId('rs:mind_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'water',
        {
            id: gameId('rs:water_tiara'),
            config: 4,
            level: 1,
            xp: 30,
            recipe: { ingredients: [gameId('rs:water_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'body',
        {
            id: gameId('rs:body_tiara'),
            config: 32,
            level: 1,
            xp: 37.5,
            recipe: { ingredients: [gameId('rs:body_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'earth',
        {
            id: gameId('rs:earth_tiara'),
            config: 8,
            level: 1,
            xp: 32.5,
            recipe: { ingredients: [gameId('rs:earth_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'fire',
        {
            id: gameId('rs:fire_tiara'),
            config: 16,
            level: 1,
            xp: 35,
            recipe: { ingredients: [gameId('rs:fire_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'cosmic',
        {
            id: gameId('rs:cosmic_tiara'),
            config: 64,
            level: 1,
            xp: 40,
            recipe: { ingredients: [gameId('rs:cosmic_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'nature',
        {
            id: gameId('rs:nature_tiara'),
            config: 256,
            level: 1,
            xp: 45,
            recipe: { ingredients: [gameId('rs:nature_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'chaos',
        {
            id: gameId('rs:chaos_tiara'),
            config: 512,
            level: 1,
            xp: 42.5,
            recipe: { ingredients: [gameId('rs:chaos_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'law',
        {
            id: gameId('rs:law_tiara'),
            config: 128,
            level: 1,
            xp: 47.5,
            recipe: { ingredients: [gameId('rs:law_talisman'), gameId('rs:tiara')] },
        },
    ],
    [
        'death',
        {
            id: gameId('rs:death_tiara'),
            config: 1024,
            level: 1,
            xp: 50,
            recipe: { ingredients: [gameId('rs:death_talisman'), gameId('rs:tiara')] },
        },
    ],
]);

export const talismans: Map<string, RunecraftingTalisman> = new Map<string, RunecraftingTalisman>([
    ['air', { id: gameId('rs:air_talisman') }],
    ['mind', { id: gameId('rs:mind_talisman') }],
    ['water', { id: gameId('rs:water_talisman') }],
    ['body', { id: gameId('rs:body_talisman') }],
    ['earth', { id: gameId('rs:earth_talisman') }],
    ['fire', { id: gameId('rs:fire_talisman') }],
    ['cosmic', { id: gameId('rs:cosmic_talisman') }],
    ['nature', { id: gameId('rs:nature_talisman') }],
    ['chaos', { id: gameId('rs:chaos_talisman') }],
    ['law', { id: gameId('rs:law_talisman') }],
    ['death', { id: gameId('rs:death_talisman') }],
    ['elemental', { id: gameId('rs:elemental_talisman') }],
]);

/**
 * Where the Chaos altar's portal puts a player: Lost City 377's runecraft.dbrow lists these tiles around the ruins
 * (3060,3585 twice), one taken at random.
 */
const CHAOS_EXITS = [
    new Position(3060, 3585, 0),
    new Position(3060, 3585, 0),
    new Position(3063, 3587, 0),
    new Position(3066, 3591, 0),
    new Position(3063, 3596, 0),
    new Position(3060, 3597, 0),
    new Position(3056, 3594, 0),
    new Position(3055, 3591, 0),
    new Position(3055, 3588, 0),
];

export const altars: Map<string, RunecraftingAltar> = new Map<string, RunecraftingAltar>([
    [
        'air',
        {
            entranceId: 2452,
            ruins: new Position(2985, 3292, 0),
            craftingId: 2478,
            portalId: 2465,
            entrances: [new Position(2841, 4830, 0)],
            exits: [new Position(2983, 3288, 0)],
        },
    ],
    [
        'mind',
        {
            entranceId: 2453,
            ruins: new Position(2982, 3514, 0),
            craftingId: 2479,
            portalId: 2466,
            entrances: [new Position(2793, 4829, 0)],
            exits: [new Position(2980, 3511, 0)],
        },
    ],
    [
        'water',
        {
            entranceId: 2454,
            ruins: new Position(3185, 3165, 0),
            craftingId: 2480,
            portalId: 2467,
            entrances: [new Position(2725, 4832, 0)],
            exits: [new Position(3182, 3162, 0)],
        },
    ],
    [
        'earth',
        {
            entranceId: 2455,
            ruins: new Position(3306, 3474, 0),
            craftingId: 2481,
            portalId: 2468,
            entrances: [new Position(2657, 4830, 0)],
            exits: [new Position(3303, 3477, 0)],
        },
    ],
    [
        'fire',
        {
            entranceId: 2456,
            ruins: new Position(3313, 3255, 0),
            craftingId: 2482,
            portalId: 2469,
            entrances: [new Position(2576, 4848, 0)],
            exits: [new Position(3310, 3252, 0)],
        },
    ],
    [
        'body',
        {
            entranceId: 2457,
            ruins: new Position(3053, 3445, 0),
            craftingId: 2483,
            portalId: 2470,
            entrances: [new Position(2523, 4838, 0)],
            exits: [new Position(3050, 3442, 0)],
        },
    ],
    [
        'cosmic',
        {
            entranceId: 2458,
            ruins: new Position(3176, 9497, 0),
            craftingId: 2484,
            portalId: 2471,
            entrances: [new Position(2142, 4813, 0), new Position(2162, 4833, 0), new Position(2142, 4853, 0), new Position(2122, 4833, 0)],
            exits: [new Position(2406, 4380, 0)],
        },
    ],
    [
        'law',
        {
            entranceId: 2459,
            ruins: new Position(2858, 3381, 0),
            craftingId: 2485,
            portalId: 2472,
            entrances: [new Position(2464, 4819, 0)],
            exits: [new Position(2858, 3378, 0)],
        },
    ],
    [
        'nature',
        {
            entranceId: 2460,
            ruins: new Position(2869, 3019, 0),
            craftingId: 2486,
            portalId: 2473,
            entrances: [new Position(2400, 4835, 0)],
            exits: [new Position(2865, 3022, 0)],
        },
    ],
    [
        'chaos',
        {
            entranceId: 2461,
            ruins: new Position(3060, 3591, 0),
            craftingId: 2487,
            portalId: 2474,
            entrances: [new Position(2275, 4847, 3)],
            exits: CHAOS_EXITS,
        },
    ],
    [
        'death',
        {
            entranceId: 2462,
            craftingId: 2488,
            portalId: 2475,
            entrances: [new Position(2208, 4829, 0)],
            exits: [new Position(1862, 4639, 0)],
        },
    ],
    [
        // On Lunar Isle, with no ruins, talisman or portal (OSRS wiki: Astral Altar, 24 July 2006); the 435's object 17010
        'astral',
        {
            craftingId: 17010,
            entrances: [],
            exits: [],
        },
    ],
]);

export const runes: Map<string, RunecraftingRune> = new Map<string, RunecraftingRune>([
    [
        'air',
        {
            id: 556,
            xp: 5.0,
            level: 1,
            essence: [gameId('rs:pure_essence'), gameId('rs:rune_essence')],
            altar: altars.get('air'),
            talisman: talismans.get('air'),
            tiara: tiaras.get('air'),
        } as RunecraftingRune,
    ],
    [
        'mind',
        {
            id: 558,
            xp: 5.5,
            level: 2,
            essence: [gameId('rs:pure_essence'), gameId('rs:rune_essence')],
            altar: altars.get('mind'),
            talisman: talismans.get('mind'),
            tiara: tiaras.get('mind'),
        } as RunecraftingRune,
    ],
    [
        'water',
        {
            id: 555,
            xp: 6,
            level: 5,
            essence: [gameId('rs:pure_essence'), gameId('rs:rune_essence')],
            altar: altars.get('water'),
            talisman: talismans.get('water'),
            tiara: tiaras.get('water'),
        } as RunecraftingRune,
    ],
    [
        'earth',
        {
            id: 557,
            xp: 6.5,
            level: 9,
            essence: [gameId('rs:pure_essence'), gameId('rs:rune_essence')],
            altar: altars.get('earth'),
            talisman: talismans.get('earth'),
            tiara: tiaras.get('earth'),
        } as RunecraftingRune,
    ],
    [
        'fire',
        {
            id: 554,
            xp: 7.0,
            level: 14,
            essence: [gameId('rs:pure_essence'), gameId('rs:rune_essence')],
            altar: altars.get('fire'),
            talisman: talismans.get('fire'),
            tiara: tiaras.get('fire'),
        } as RunecraftingRune,
    ],
    [
        'body',
        {
            id: 559,
            xp: 7.5,
            level: 20,
            essence: [gameId('rs:pure_essence'), gameId('rs:rune_essence')],
            altar: altars.get('body'),
            talisman: talismans.get('body'),
            tiara: tiaras.get('body'),
        } as RunecraftingRune,
    ],
    [
        'cosmic',
        {
            id: 564,
            xp: 8.0,
            level: 27,
            essence: [gameId('rs:pure_essence')],
            altar: altars.get('cosmic'),
            talisman: talismans.get('cosmic'),
            tiara: tiaras.get('cosmic'),
        } as RunecraftingRune,
    ],
    [
        'chaos',
        {
            id: 562,
            xp: 8.5,
            level: 35,
            essence: [gameId('rs:pure_essence')],
            altar: altars.get('chaos'),
            talisman: talismans.get('chaos'),
            tiara: tiaras.get('chaos'),
        } as RunecraftingRune,
    ],
    [
        'nature',
        {
            id: 561,
            xp: 9.0,
            level: 44,
            essence: [gameId('rs:pure_essence')],
            altar: altars.get('nature'),
            talisman: talismans.get('nature'),
            tiara: tiaras.get('nature'),
        } as RunecraftingRune,
    ],
    [
        'law',
        {
            id: 563,
            xp: 9.5,
            level: 54,
            essence: [gameId('rs:pure_essence')],
            altar: altars.get('law'),
            talisman: talismans.get('law'),
            tiara: tiaras.get('law'),
        } as RunecraftingRune,
    ],
    [
        'death',
        {
            id: 560,
            xp: 10.0,
            level: 65,
            essence: [gameId('rs:pure_essence')],
            altar: altars.get('death'),
            talisman: talismans.get('death'),
            tiara: tiaras.get('death'),
        } as RunecraftingRune,
    ],
    [
        'astral',
        {
            id: gameId('rs:astral_rune'),
            xp: 8.7,
            level: 40,
            essence: [gameId('rs:pure_essence')],
            altar: altars.get('astral'),
        } as RunecraftingRune,
    ],
]);

export const combinationRunes: Map<string, RunecraftingCombinationRune> = new Map<string, RunecraftingCombinationRune>([
    [
        'mist',
        {
            altar: [altars.get('air'), altars.get('water')],
            id: 4695,
            level: 6,
            talisman: [talismans.get('air'), talismans.get('water')],
            tiara: [tiaras.get('air'), tiaras.get('water')],
            runes: [runes.get('air'), runes.get('water')],
            xp: [8.0, 8.5],
        } as RunecraftingCombinationRune,
    ],
    [
        'dust',
        {
            id: 4696,
            level: 10,
            xp: [8.3, 9.0],
            altar: [altars.get('air'), altars.get('earth')],
            talisman: [talismans.get('air'), talismans.get('earth')],
            runes: [runes.get('air'), runes.get('earth')],
            tiara: [tiaras.get('air'), tiaras.get('earth')],
        } as RunecraftingCombinationRune,
    ],
    [
        'mud',
        {
            id: 4698,
            level: 13,
            xp: [9.3, 9.5],
            altar: [altars.get('water'), altars.get('earth')],
            talisman: [talismans.get('water'), talismans.get('earth')],
            runes: [runes.get('water'), runes.get('earth')],
            tiara: [tiaras.get('water'), tiaras.get('earth')],
        } as RunecraftingCombinationRune,
    ],
    [
        'smoke',
        {
            id: 4697,
            level: 15,
            xp: [8.5, 9.5],
            altar: [altars.get('air'), altars.get('fire')],
            talisman: [talismans.get('air'), talismans.get('fire')],
            runes: [runes.get('air'), runes.get('fire')],
            tiara: [tiaras.get('air'), tiaras.get('fire')],
        } as RunecraftingCombinationRune,
    ],
    [
        'steam',
        {
            id: 4694,
            level: 19,
            xp: [9.3, 10.0],
            altar: [altars.get('water'), altars.get('fire')],
            talisman: [talismans.get('water'), talismans.get('fire')],
            runes: [runes.get('water'), runes.get('fire')],
            tiara: [tiaras.get('water'), tiaras.get('fire')],
        } as RunecraftingCombinationRune,
    ],
    [
        'lava',
        {
            id: 4699,
            level: 23,
            xp: [10.0, 10.5],
            altar: [altars.get('earth'), altars.get('fire')],
            talisman: [talismans.get('earth'), talismans.get('fire')],
            runes: [runes.get('earth'), runes.get('fire')],
            tiara: [tiaras.get('earth'), tiaras.get('fire')],
        } as RunecraftingCombinationRune,
    ],
]);

export function getEntityByAttr<T>(entities: Map<any, T>, attr: string, value: unknown): T | null {
    let entity: T | null = null;
    const splits = attr.split('.');

    // Handles dot seperated attribute names.
    if (splits.length === 2) {
        entities.forEach(e => {
            if (e[splits[0]][splits[1]] === value) {
                entity = e;
            }
        });
    }

    // Handles single attribute name.
    if (splits.length === 1) {
        entities.forEach(e => {
            if (e[attr] === value) {
                entity = e;
            }
        });
    }

    return entity;
}

export function getEntityIds<T>(entities: Map<any, T>, property: keyof T): number[] {
    const entityIds: number[] = [];
    entities.forEach((entity: T) => {
        if (entity[property] && typeof entity[property] === 'number') {
            const tempnum: number = entity[property] as any;
            entityIds.push(tempnum);
        }
    });
    return entityIds;
}

export function runeMultiplier(runeId: number, level: number): number {
    switch (runeId) {
        case 556:
            return Math.floor(level / 11.0) + 1;
        case 558:
            return Math.floor(level / 14.0) + 1;
        case 555:
            return Math.floor(level / 19.0) + 1;
        case 557:
            return Math.floor(level / 26.0) + 1;
        case 554:
            return Math.floor(level / 35.0) + 1;
        case 559:
            return Math.floor(level / 46.0) + 1;
        case 564:
            return Math.floor(level / 59.0) + 1;
        case 562:
            return Math.floor(level / 74.0) + 1;
        case 561:
            return Math.floor(level / 91.0) + 1;
        case 9075:
            // Astral: two each from level 82 (OSRS wiki: Runecraft)
            return Math.floor(level / 82.0) + 1;
        case 563:
            return 1.0;
        case 560:
            return 1.0;
    }

    return 1.0;
}
