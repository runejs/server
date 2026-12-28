import type { Direction } from '@engine/world/direction';
/**
 * Whether a source's NPC id (2004scape's, Lost City's) is the same NPC in the 435 cache. Ids were mostly appended between 2004 and 2006, but
 * not only: some were given to other NPCs, some renamed, some became an NPC that shows one of several by a varbit.
 */
export type IdClass =
    /** The same name and models. */
    | 'same'
    /** The same name, other models: the NPC's look remade by 2006 (the 435 definition governs it). */
    | 'remodelled'
    /**
     * Another name, the same NPC: the same models (Jakut → Jukat), or a rename the game made with new models that
     * the combat import's reviewed list names (Giant → Hill Giant).
     */
    | 'renamed'
    /**
     * No name in 435, but it turns into one of several NPCs by a varbit or varp (quest state), one of them under
     * the source's name: the same NPC (647, Reldo). Keyed by the 435 id; the client shows the form.
     */
    | 'transforms'
    /** No name in 435, and none of its forms has the source's name. Not imported. */
    | 'unnamed'
    /** Another name and other models: another NPC, or one changed past telling. Not imported. */
    | 'other';

export interface NpcLook {
    name?: string | null;
    models?: number[];
    /** The names of the NPCs it turns into, for one that has forms. */
    forms?: (string | null | undefined)[];
    /** Whether it turns into others by a variable itself (the source's multivar/multinpc), with no name of its own. */
    multi?: boolean;
}

export const IMPORTED_CLASSES: ReadonlySet<IdClass> = new Set(['same', 'remodelled', 'renamed', 'transforms']);

const sameName = (a?: string | null, b?: string | null): boolean => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const sameModels = (a: number[] = [], b: number[] = []): boolean =>
    a.length > 0 && a.length === b.length && a.every((model, i) => model === b[i]);

/**
 * @param renamed The renames known to be the same NPC, by the 435 name (lower case) to the source's (npc-combat-import's
 * RENAMED).
 */
export const classifyId = (from2004: NpcLook, in435: NpcLook, renamed: Record<string, readonly string[]> = {}): IdClass => {
    if (sameName(from2004.name, in435.name)) {
        return sameModels(from2004.models, in435.models) ? 'same' : 'remodelled';
    }
    if (
        sameModels(from2004.models, in435.models) ||
        (renamed[(in435.name ?? '').trim().toLowerCase()] ?? []).some(earlier => sameName(earlier, from2004.name))
    ) {
        return 'renamed';
    }
    // Nameless in 435 and turning into others: the same NPC where one of its forms has the source's name, or where the
    // source's is a nameless NPC turning into others too, at the same id (Reldo 647 in both)
    if (
        !in435.name &&
        (in435.forms ?? []).length &&
        ((in435.forms ?? []).some(form => sameName(form, from2004.name)) || (from2004.multi && !from2004.name))
    ) {
        return 'transforms';
    }
    return in435.name ? 'other' : 'unnamed';
};

/**
 * NPCs placed on water on purpose, kept where the map says no one can walk: fishing spots and the birds that swim.
 * By the 435 name.
 */
export const ON_WATER: ReadonlySet<string> = new Set(['fishing spot', 'duck', 'swan', 'seagull', 'gull']);

/**
 * The source's placements the game had dropped by 2006-07, each with the source that says so: the import follows the
 * era (an NPC by the source's id, in a map square).
 */
export const GONE_BY_2006: readonly { id: number; square: string; source: string }[] = [];

/**
 * The source's placements that no page of late 2006 has there, alone among its spawns and with nothing of their name near in any
 * other list: an NPC by the source's id, on the tile the source gives it, each with what says where it lived.
 */
export const MISPLACED: readonly { id: number; at: { x: number; y: number; level: number }; source: string }[] = [
    {
        id: 1183,
        at: { x: 3259, y: 3257, level: 0 },
        source: "an elf warrior among Lumbridge's cows: tip.it (12 October 2006) and the RuneScape wiki (5 October 2006) have them in Lletya and Isafdar only",
    },
    {
        id: 1994,
        at: { x: 3321, y: 3321, level: 0 },
        source: 'a jackal by the Exam Centre: "The desert south of Pollnivneach and north of Sophanem" (tip.it, 12 October 2006)',
    },
];

/**
 * The giants whose tile is one of their other looks': the source has every one as the first of its kind (fire 110, ice 111, moss 112, hill 117), and
 * the 435 cache has them in several, some with a sword or a club. Each tile's is the one that stands on it in OSRS's recordings, up to ten
 * times of ten and at least twice as often as any other. A giant that no recording passes stays the source's.
 *
 * UNVERIFIED (CB-98): that 2006 had the same look on the same tile. A film of 2005 to 2007 at one of these places would settle it.
 */
const GIANTS: readonly { id: number; becomes: number; at: readonly (readonly [x: number, y: number, level: number])[] }[] = [
    {
        id: 110,
        becomes: 1584,
        at: [
            [2628, 9543, 2],
            [2634, 9577, 2],
            [2635, 9562, 2],
            [2643, 9563, 2],
            [2664, 9482, 0],
            [3252, 9359, 0],
        ],
    },
    {
        id: 110,
        becomes: 1586,
        at: [
            [2630, 9551, 2],
            [2640, 9566, 2],
            [2655, 9480, 0],
            [2667, 9496, 0],
            [3244, 9369, 0],
        ],
    },
    { id: 111, becomes: 3072, at: [[2817, 3514, 0]] },
    {
        id: 111,
        becomes: 4686,
        at: [
            [2804, 3507, 0],
            [2824, 3510, 0],
            [2978, 3956, 0],
        ],
    },
    {
        id: 112,
        becomes: 1587,
        at: [
            [2636, 9528, 0],
            [2640, 9583, 0],
            [2647, 9487, 0],
            [2647, 9554, 0],
            [2673, 9592, 0],
            [2680, 9544, 0],
            [2692, 3204, 0],
            [2695, 3216, 0],
            [2834, 3242, 0],
            [3139, 3818, 0],
            [3140, 3805, 0],
        ],
    },
    {
        id: 112,
        becomes: 1588,
        at: [
            [2554, 3401, 0],
            [2646, 9484, 0],
            [2648, 9537, 0],
            [2654, 9587, 0],
            [2680, 9594, 0],
            [2682, 9573, 0],
            [2691, 3215, 0],
            [2827, 3246, 0],
            [3167, 9879, 0],
        ],
    },
    {
        id: 112,
        becomes: 4688,
        at: [
            [2642, 9518, 0],
            [2659, 9548, 0],
            [2699, 3212, 0],
            [3141, 3826, 0],
        ],
    },
    {
        id: 117,
        becomes: 4689,
        at: [
            [2369, 3401, 0],
            [2548, 3147, 0],
            [2905, 9732, 0],
            [3099, 9832, 0],
            [3117, 9843, 0],
        ],
    },
    {
        id: 117,
        becomes: 4690,
        at: [
            [2371, 3398, 0],
            [2372, 3401, 0],
            [2507, 3149, 0],
            [2907, 9735, 0],
            [3100, 9836, 0],
            [3122, 9844, 0],
        ],
    },
    {
        id: 117,
        becomes: 4691,
        at: [
            [2902, 9736, 0],
            [3107, 9835, 0],
            [3110, 9845, 0],
        ],
    },
    {
        id: 117,
        becomes: 4692,
        at: [
            [2372, 3395, 0],
            [3113, 9831, 0],
            [3117, 9835, 0],
        ],
    },
    {
        id: 117,
        becomes: 4693,
        at: [
            [2369, 3394, 0],
            [2913, 9741, 0],
            [3106, 9827, 0],
            [3116, 9832, 0],
        ],
    },
];

/**
 * The source's placements the game had moved by 2006-07, each with where it went and the source: placed there instead
 * (an NPC by the source's id, from the tile the source gives it). `becomes` names the 435 NPC that stood there instead,
 * where a rework replaced it (it keeps the source's wander); `wander` is how far it wanders by then, where the source
 * says (0: it stands still). An NPC that only stopped wandering moves to its own tile.
 */
export const MOVED_BY_2006: readonly {
    id: number;
    from: { x: number; y: number; level: number };
    to: { x: number; y: number; level: number };
    becomes?: number;
    wander?: number;
    /** Which way it faces, where that is not the import's south. */
    face?: Direction;
    source: string;
    /** What is not proven about it, carried into the spawn file as its `___unverified` note. */
    unverified?: string;
}[] = [
    {
        id: 875,
        from: { x: 2506, y: 3021, level: 0 },
        to: { x: 2513, y: 3034, level: 0 },
        source: "Gu'Tanoth's food counter stands at 2506,3023 in the 377's map and at 2513,3036 in the 435's, and its trader behind it (the OSRS wiki's Ogre trader has him at 2513,3034)",
    },
    {
        id: 1399,
        from: { x: 2576, y: 3850, level: 0 },
        to: { x: 2580, y: 3851, level: 0 },
        source: 'There is water on every side of it, in the 377 and in the 435, and nobody could fish it. The four spots by Fisherman Frodi move among sixteen tiles along the pier (OSRS recordings 91, 312, 361 and 1437), of which this is one of the nearest',
    },
    {
        id: 171,
        from: { x: 2390, y: 9810, level: 0 },
        to: { x: 2409, y: 9817, level: 0 },
        source: "The Eyes of Glouphrie, 15 August 2006, rebuilt his cave: Brimstail's old tile is part of the machine in the 435 map. The OSRS wiki and 2009scape's npc_spawns.json have him at the new one",
    },
    {
        id: 2564,
        from: { x: 1936, y: 4966, level: 0 },
        to: { x: 1936, y: 4966, level: 0 },
        wander: 0,
        source: 'Ordan at the Blast Furnace stands still, taking the ores the miners bring him (OSRS recordings 1757 and 3278)',
    },
    {
        id: 740,
        from: { x: 2809, y: 3086, level: 0 },
        to: { x: 2809, y: 3086, level: 0 },
        wander: 3,
        source: 'Trufitus never goes farther than three tiles, though his hut stands open to the west: 796 sightings in nine OSRS recordings (1858, 1102, 75 and others)',
    },
    {
        id: 3290,
        from: { x: 3110, y: 3366, level: 2 },
        to: { x: 3110, y: 3366, level: 2 },
        source: "Ernest the Chicken, reworked 20 February 2006: Ernest, a chicken for as long as the player's quest says (varp 32), stands by the machine (2009scape's npc_spawns.json, which has the plain chicken 288, standing still) and wanders about the room: eKa4xwh0sr8 (24 November 2007) and U6aOBgsjDjY (13 August 2008) show it in different places",
    },
    ...[
        { x: 3354, y: 9679, level: 2 },
        { x: 3357, y: 9707, level: 2 },
    ].map(at => ({
        id: 3102,
        from: at,
        to: at,
        becomes: 3098,
        source: 'The Telekinetic Theatre: the Telekinetic Guardian stands by the exit of all five mazes seen, both on this floor among them (OSRS recording 1757); the Maze Guardian is who the statue becomes',
    })),
    {
        id: 749,
        from: { x: 2925, y: 3255, level: 1 },
        to: { x: 2925, y: 3255, level: 1 },
        becomes: 104,
        source: "Melzar's Maze: one ghost has the orange key, among others that look the same (tmPf68hogzw, 28 February 2007: two without, the third with)",
        unverified: 'UNVERIFIED (CQ-52): which of the five it is. A film of them killed one after the other would settle it.',
    },
    {
        id: 749,
        from: { x: 2926, y: 3254, level: 1 },
        to: { x: 2926, y: 3254, level: 1 },
        becomes: 104,
        source: "Melzar's Maze: one ghost has the orange key, among others that look the same (tmPf68hogzw, 28 February 2007: two without, the third with)",
        unverified: 'UNVERIFIED (CQ-52): which of the five it is. A film of them killed one after the other would settle it.',
    },
    {
        id: 749,
        from: { x: 2929, y: 3249, level: 1 },
        to: { x: 2929, y: 3249, level: 1 },
        becomes: 104,
        source: "Melzar's Maze: one ghost has the orange key, among others that look the same (tmPf68hogzw, 28 February 2007: two without, the third with)",
        unverified: 'UNVERIFIED (CQ-52): which of the five it is. A film of them killed one after the other would settle it.',
    },
    {
        id: 749,
        from: { x: 2930, y: 3253, level: 1 },
        to: { x: 2930, y: 3253, level: 1 },
        becomes: 104,
        source: "Melzar's Maze: one ghost has the orange key, among others that look the same (tmPf68hogzw, 28 February 2007: two without, the third with)",
        unverified: 'UNVERIFIED (CQ-52): which of the five it is. A film of them killed one after the other would settle it.',
    },
    {
        id: 458,
        from: { x: 3235, y: 3153, level: 0 },
        to: { x: 3147, y: 3175, level: 0 },
        source: "The Restless Ghost, reworked 22 May 2006: Father Urhney's shack is in the west of Lumbridge Swamp (the 435 map's door 15056 at 3147,3172; OSRS wiki); 2004scape's spot is the swamp mine's rocks",
    },
    {
        id: 296,
        from: { x: 2958, y: 3511, level: 0 },
        to: { x: 2957, y: 3513, level: 0 },
        becomes: 4493,
        source: "Goblin Diplomacy, reworked 17 July 2006: the rework's General Bentnoze in the generals' hut (2009scape's npc_spawns.json and GoblinDiplomacy)",
    },
    {
        id: 297,
        from: { x: 2957, y: 3511, level: 0 },
        to: { x: 2957, y: 3512, level: 0 },
        becomes: 4494,
        source: "Goblin Diplomacy, reworked 17 July 2006: the rework's General Wartface in the generals' hut (2009scape's npc_spawns.json and GoblinDiplomacy)",
    },
    {
        id: 286,
        from: { x: 3110, y: 3367, level: 2 },
        to: { x: 3111, y: 3367, level: 2 },
        wander: 0,
        source: "Ernest the Chicken, reworked 20 February 2006: Professor Oddenstein stands at his machine (2009scape's npc_spawns.json)",
    },
    {
        // Where the source has him, the middle of the field he roams, with the range the recordings show
        id: 2024,
        from: { x: 3565, y: 3288, level: 0 },
        to: { x: 3565, y: 3288, level: 0 },
        wander: 13,
        source: 'the Strange Old Man roams the Barrows mounds: 522 sightings on 128 tiles, x 3553-3577, y 3275-3298, in OSRS recordings 86, 1764, 1885, 3275 and 3276; RuneScape Wiki, 17 September 2007: "can be found digging in the Barrows mounds"',
        unverified:
            "UNVERIFIED (NS-76): that he roams all the Barrows mounds is OSRS's recordings; no 2006 source gives his tile or range. A 2005-07 video would settle it.",
    },
    {
        // The source has William twice, here and by the Lava Dragon Isle where he belongs, and no Ian
        id: 1778,
        from: { x: 2967, y: 3765, level: 0 },
        to: { x: 2967, y: 3765, level: 0 },
        becomes: 1779,
        source: 'Ian of the team-2 cape walks along the northern border of the Forgotten Cemetery (OSRS wiki, Ian), whose northernmost graves are at y 3764 on the 435 map',
        unverified:
            "UNVERIFIED (MR-24): that the cape seller Lost City's list has on this tile, as a second William, is Ian; the OSRS wiki has Ian here and William by the Lava Dragon Isle only. A recording or a 2005-07 video of him would settle his tile.",
    },
    // The Imperial Guard's camp in Burthorpe: Lost City 377's death_soldier.rs2 turns each of them, and the 435 map has what they look at
    ...[
        {
            id: 1063,
            face: 'NORTH' as const,
            at: [2891, 2892, 2893, 2894, 2895].flatMap(x => [3537, 3539].map(y => ({ x, y }))),
            what: 'their sergeant',
        },
        { id: 1064, face: 'EAST' as const, at: [3531, 3533].map(y => ({ x: 2900, y })), what: 'the dummies' },
        { id: 1066, face: 'EAST' as const, at: [{ x: 2892, y: 3532 }], what: 'the fire' },
        { id: 1068, face: 'WEST' as const, at: [{ x: 2894, y: 3532 }], what: 'the fire' },
        { id: 1069, face: 'WEST' as const, at: [{ x: 2840, y: 3589 }], what: 'the path down' },
    ].flatMap(({ id, face, at, what }) =>
        at.map(tile => ({
            id,
            from: { ...tile, level: 0 },
            to: { ...tile, level: 0 },
            face,
            source: `the Imperial Guard's soldiers look at ${what} (Lost City 377, death_soldier.rs2)`,
        })),
    ),
    // The H.A.M. camp under Lumbridge: its members sit about two fires, and its deacon goes to and fro before those he preaches to
    ...[
        { face: 'EAST' as const, x: 3151, y: 9625 },
        { face: 'WEST' as const, x: 3153, y: 9625 },
        { face: 'NORTHEAST' as const, x: 3180, y: 9630 },
        { face: 'WEST' as const, x: 3182, y: 9631 },
    ].map(({ face, x, y }) => ({
        id: 1716,
        from: { x, y, level: 0 },
        to: { x, y, level: 0 },
        face,
        source: 'the H.A.M. members look at the fire they sit by (OSRS recordings 1723, 3199, 3202 and 3275)',
    })),
    {
        id: 1713,
        from: { x: 3165, y: 9628, level: 0 },
        to: { x: 3165, y: 9628, level: 0 },
        wander: 2,
        source: 'the H.A.M. deacon never goes farther than two tiles: 277 times in OSRS recordings 1723, 3199, 3202 and 3275, on x 3163 to 3167 and y 9626 to 9629',
    },
    {
        id: 1062,
        from: { x: 2900, y: 3532, level: 0 },
        to: { x: 2900, y: 3532, level: 0 },
        wander: 2,
        source: 'the sergeant by the dummies never goes farther than two tiles: 62 shouts in OSRS recordings 1445, 3131, 3247 and 3250, on x 2898 to 2900 and y 3530 to 3534',
    },
    // Father Lawrence's sleeping congregation, on the source's tiles, turned to the lectern
    ...[
        { id: 3326, at: { x: 3256, y: 3481, level: 0 } },
        { id: 3327, at: { x: 3253, y: 3477, level: 0 } },
    ].map(({ id, at }) => ({
        id,
        from: at,
        to: at,
        face: 'NORTH' as const,
        source: "Romeo & Juliet, reworked 7 March 2006: the two asleep in Varrock church's pews, on Lost City 377's tiles",
        unverified:
            "UNVERIFIED (CQ-3): which way the two sleepers face; Lost City 377's map has their tiles only. A video would settle it.",
    })),
    {
        id: 1544,
        from: { x: 2785, y: 4456, level: 0 },
        to: { x: 2783, y: 4456, level: 0 },
        source: "The Haunted Mine: the cart on the short rail by Treus Dayth's crate stands on it, not a tile off its end, where nothing calls it (OSRS recording 1768, t5899)",
    },
    ...GIANTS.flatMap(({ id, becomes, at }) =>
        at.map(([x, y, level]) => ({
            id,
            from: { x, y, level },
            to: { x, y, level },
            becomes,
            source: "the giant of this look stands here in OSRS's recordings (plans/server/review/fights-never-named.md)",
        })),
    ),
];

/**
 * A herd of the desert's goats: the area the RuneScape wiki had on 18 October 2006, and each goat by its id and home. The tiles are
 * the OSRS wiki's pins, and the middles of what each goat walks in OSRS's recordings of 2024-25: a box of 11 by 11 tiles, so five from
 * home. 4930, 4931 and the billy goat 4932 are dark; 4933, 4934 and the billy goat 4935 light.
 */
const herd = (area: string, goats: readonly (readonly [id: number, x: number, y: number])[]) =>
    goats.map(([id, x, y]) => ({
        id,
        at: { x, y, level: 0 },
        wander: 5,
        source: `Desert goats, 18 October 2006: ${area} (the RuneScape wiki of that day, Goat, rev 30811, and Billy goat, rev 30356; each goat's kind and home by OSRS recordings and wiki pins)`,
    }));

/**
 * NPCs the game added by 2006-07 that the source's map does not have, each where it stood and with the source that
 * says so (skipped where the source does place it, in the same square): placed as if the source had them, checked like any placement (an NPC by its 435 id; no wander unless the
 * source gives one).
 */
export const ADDED_BY_2006: readonly {
    id: number;
    at: { x: number; y: number; level: number };
    wander?: number;
    source: string;
}[] = [
    {
        id: 4946,
        at: { x: 2720, y: 3430, level: 0 },
        wander: 4,
        source: "Capes of Achievement, 18 October 2006: Ignatius Vulcan, Master of Firemaking, in the woods south of Seers' Village (the RuneScape wiki, 10 November 2006, rev 36528). The tile and how far he wanders are the OSRS wiki's (UNVERIFIED, MR-36)",
    },
    // The gnomes who look after the three spirit tree patches of the 435 map, each home the middle of where they were seen
    ...[
        { id: 4560, at: { x: 3060, y: 3256, level: 0 }, seen: 'Frizzy Skernip, 65 times on x 3055 to 3065 and y 3251 to 3261' },
        { id: 4561, at: { x: 2616, y: 3859, level: 0 }, seen: 'Yulf Squecks, 11 times on x 2613 to 2618 and y 3856 to 3863' },
        { id: 4562, at: { x: 2800, y: 3202, level: 0 }, seen: 'Praistan Ebola, 21 times on x 2795 to 2804 and y 3198 to 3206' },
    ].map(({ id, at, seen }) => ({
        id,
        at,
        wander: 5,
        source: `the spirit trees' gardeners, whom the source's map has not: ${seen} (OSRS recordings)`,
    })),
    // UNVERIFIED (MR-33): which kind stands on which tile is OSRS's of 2024-25, no source of 2006 has it. The goat at 3366,3034 was in no
    // recording: its kind is a guess, that of the goat beside it. A film of the herds from 2006-07 would settle them
    ...herd('north of Pollnivneach', [
        [4930, 3335, 3019],
        [4933, 3337, 3020],
        [4931, 3338, 3021],
        [4931, 3364, 3033],
        [4932, 3364, 3034],
        [4931, 3365, 3036],
        [4931, 3366, 3034],
    ]),
    ...herd('north of Sophanem', [
        [4935, 3324, 2841],
        [4934, 3325, 2843],
        [4934, 3325, 2845],
        [4933, 3326, 2847],
        [4933, 3327, 2844],
    ]),
    ...herd('north-west of Uzer, near the mine', [
        [4935, 3437, 3154],
        [4934, 3438, 3152],
        [4933, 3438, 3153],
        [4934, 3439, 3154],
        [4933, 3440, 3152],
    ]),
    ...herd('west of the Kalphite Lair, by fairy ring BIQ', [
        [4933, 3206, 3082],
        [4933, 3207, 3081],
        [4934, 3207, 3083],
        [4935, 3208, 3080],
        [4934, 3208, 3082],
        [4934, 3209, 3081],
    ]),
    ...herd("north-west of Nardah (Jagex's manual too, 5 January 2007), and south-west of it, as the wiki had it by August 2007", [
        [4933, 3395, 2932],
        [4934, 3396, 2934],
        [4935, 3397, 2932],
        [4930, 3409, 2889],
        [4931, 3411, 2885],
        [4932, 3413, 2888],
        [4931, 3415, 2885],
    ]),
    {
        id: 3324,
        at: { x: 3159, y: 3433, level: 0 },
        source: "Romeo & Juliet, reworked 7 March 2006: Draul Leptoc, Juliet's father, downstairs in her house (2009scape's npc_spawns.json)",
    },
    {
        id: 3325,
        at: { x: 3161, y: 3432, level: 1 },
        source: "Romeo & Juliet, reworked 7 March 2006: Phillipa, Juliet's cousin, upstairs in her house (2009scape's npc_spawns.json)",
    },
    {
        id: 4650,
        at: { x: 3041, y: 3194, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): Trader Stan at Port Sarim's dock (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4651,
        at: { x: 2143, y: 3121, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Tyras (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4651,
        at: { x: 2760, y: 3239, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Brimhaven (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4652,
        at: { x: 2674, y: 3144, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Khazard (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4652,
        at: { x: 3701, y: 3501, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Phasmatys (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4653,
        at: { x: 3671, y: 2930, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Mos le'Harmless (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4653,
        at: { x: 2954, y: 3154, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Musa Point (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4653,
        at: { x: 3040, y: 3192, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Sarim (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4653,
        at: { x: 2794, y: 3414, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Catherby (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4654,
        at: { x: 2145, y: 3122, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Tyras (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4654,
        at: { x: 2674, y: 3146, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Khazard (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4654,
        at: { x: 3001, y: 3033, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of the Shipyard (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4655,
        at: { x: 3701, y: 3503, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Phasmatys (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4655,
        at: { x: 2954, y: 3157, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Musa Point (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4656,
        at: { x: 3038, y: 3192, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Port Sarim (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4656,
        at: { x: 2760, y: 3238, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Brimhaven (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4656,
        at: { x: 2795, y: 3414, level: 0 },
        source: "Charter ships (in the 435 cache's charter map, widget 95): a Trader Crewmember at the dock of Catherby (2009scape's npc_spawns.json; charters came after 2004scape)",
    },
    {
        id: 4495,
        at: { x: 2956, y: 3513, level: 0 },
        source: "Goblin Diplomacy, reworked 17 July 2006: Grubfoot, the generals' goblin (dressed by varp 62), in their hut (2009scape's npc_spawns.json has 2957,3512, Wartface's tile; beside it)",
    },
];

/** A placement where the game had it by 2006: moved if MOVED_BY_2006 says so, with the source; as it is otherwise. */
export const placedBy2006 = <P extends { id: number; x: number; y: number; level: number }>(
    placement: P,
): P & { movedBy?: string; was?: number; wander?: number; face?: Direction; unverified?: string } => {
    const move = MOVED_BY_2006.find(
        ({ id, from }) => id === placement.id && from.x === placement.x && from.y === placement.y && from.level === placement.level,
    );
    if (!move) {
        return placement;
    }
    return {
        ...placement,
        ...move.to,
        movedBy: move.source,
        ...(move.becomes !== undefined ? { id: move.becomes, was: placement.id } : {}),
        ...(move.wander !== undefined ? { wander: move.wander } : {}),
        ...(move.face !== undefined ? { face: move.face } : {}),
        ...(move.unverified !== undefined ? { unverified: move.unverified } : {}),
    };
};

/**
 * Areas whose placements wait on a decision about the content there: left out, saying why, until it is made.
 */
export const HELD: readonly { from: { x: number; y: number }; to: { x: number; y: number }; reason: string }[] = [
    {
        from: { x: 2756, y: 3390 },
        to: { x: 2780, y: 3412 },
        reason: "Keep Le Faye: how the classic quests' keep and The Unholy Grail's share it is still to be decided",
    },
];

/**
 * The source's placements that content spawns itself, so the world must not: an NPC a quest summons for each player in a
 * private copy of its scene (an NPC by the source's id, on the tile the source gives it), each with the content.
 */
export const LEFT_TO_CONTENT: readonly { id: number; at: { x: number; y: number; level: number }; content: string }[] = [
    {
        id: 879,
        at: { x: 3229, y: 3370, level: 0 },
        content: 'Demon Slayer (reworked 2006): Delrith is summoned for each player in a private copy of the stone circle',
    },
];

/** The same for all a place's people of these kinds, where they are placed by hand. */
export const PLACED_BY_HAND: readonly {
    ids: readonly number[];
    from: { x: number; y: number };
    to: { x: number; y: number };
    content: string;
}[] = [
    {
        ids: [822, 824, 825, 827, 828, 829, 830, 831, 835, 841, 842],
        from: { x: 3260, y: 3008 },
        to: { x: 3327, y: 3135 },
        content:
            "the Desert Mining Camp and Irena (npc-spawns/desert): The Tourist Trap's rework of 30 October 2006 has other people, and more of them, than Lost City's game of that May; tile by tile and with their kinds on Old School's pages, and where four recordings see them (1858, 3168, 3273, 3792)",
    },
    {
        ids: [822, 824, 825, 827, 828, 829, 842],
        from: { x: 3264, y: 9408 },
        to: { x: 3327, y: 9471 },
        content: "the Desert Mining Camp's mine (npc-spawns/desert): as the camp above it",
    },
];
/** Whose content places this one, if any does. */
export const leftToContent = (id: number, { x, y, level }: { x: number; y: number; level: number }): string | undefined =>
    LEFT_TO_CONTENT.find(left => left.id === id && left.at.x === x && left.at.y === y && left.at.level === level)?.content ??
    PLACED_BY_HAND.find(({ ids, from, to }) => ids.includes(id) && x >= from.x && x <= to.x && y >= from.y && y <= to.y)?.content;

/** Why a placement is left out, when it is. */
export type Exclusion =
    | { reason: 'id'; idClass: IdClass }
    | { reason: 'unwalkable' }
    | { reason: 'near-hand-spawn' }
    | { reason: 'cast' }
    | { reason: 'era'; source: string }
    | { reason: 'misplaced'; source: string }
    | { reason: 'held'; why: string }
    | { reason: 'content'; content: string };

/** How near, in tiles, a hand-placed spawn of the same NPC makes a placement a duplicate of it. */
export const DUPLICATE_DISTANCE = 8;
/** A type 2004scape places at most this often is one NPC (a named person), not a crowd. */
export const UNIQUE_PLACEMENTS = 2;

export interface PlacementFacts {
    idClass: IdClass;
    /** The 435 name, lower case. */
    name435: string | null;
    /** False where the 435 map's floor blocks the tile and the source's own map does not: the area changed since. */
    walkable: boolean;
    /** A hand-placed spawn of the same NPC within DUPLICATE_DISTANCE, on the same level. */
    handSpawnNear: boolean;
    /** A hand-placed spawn of the same NPC anywhere. */
    handSpawnAnywhere: boolean;
    /** How many times 2004scape places this type. */
    placementsOfType: number;
    /** Gone by 2006 (GONE_BY_2006): the source that says so. */
    goneBy2006?: string;
    /** Where it never was (MISPLACED): the source that says so. */
    misplaced?: string;
    /** In an area held for a decision (HELD): why. */
    held?: string;
    /** Spawned by content itself (LEFT_TO_CONTENT): which. */
    leftToContent?: string;
}

/** Why a placement is left out, or null when it is imported. Hand-placed spawns always win. */
export const exclusionOf = (facts: PlacementFacts): Exclusion | null => {
    if (!IMPORTED_CLASSES.has(facts.idClass)) {
        return { reason: 'id', idClass: facts.idClass };
    }
    if (facts.leftToContent) {
        return { reason: 'content', content: facts.leftToContent };
    }
    if (facts.held) {
        return { reason: 'held', why: facts.held };
    }
    if (facts.goneBy2006) {
        return { reason: 'era', source: facts.goneBy2006 };
    }
    if (facts.misplaced) {
        return { reason: 'misplaced', source: facts.misplaced };
    }
    if (facts.handSpawnNear) {
        return { reason: 'near-hand-spawn' };
    }
    if (facts.handSpawnAnywhere && facts.placementsOfType <= UNIQUE_PLACEMENTS) {
        return { reason: 'cast' };
    }
    if (!facts.walkable && !ON_WATER.has(facts.name435 ?? '')) {
        return { reason: 'unwalkable' };
    }
    return null;
};

/**
 * People and monsters at their posts, for whom Lost City 377 has no range and the import would take five tiles: guards, shopkeepers, those who sit
 * or lie. No recording of OSRS's shows one of them take a step (all 547 read, 25 December 2026), nor on any tile but the same one or, of several,
 * their own; three recordings of each or more, up to 56, or fewer where Lost City 289 says as well that they do not move.
 */
const AT_THEIR_POSTS = [
    200, 225, 305, 337, 338, 339, 343, 530, 531, 595, 706, 744, 782, 784, 805, 881, 1056, 1057, 1058, 1059, 1099, 1100, 1150, 1151, 1169,
    1170, 1173, 1203, 1206, 1215, 1278, 1296, 1297, 1298, 1299, 1302, 1304, 1360, 1373, 1374, 1375, 1395, 1396, 1397, 1398, 1458, 1461,
    1462, 1526, 1702, 1704, 1705, 1716, 1834, 1840, 1862, 1875, 1920, 1927, 1928, 1929, 1930, 1985, 2020, 2040, 2041, 2142, 2163, 2164,
    2193, 2206, 2254, 2312, 2354, 2355, 2435, 2438, 2458, 2704, 2732, 2733, 2825, 2827, 2829, 2879, 2941, 3022, 3043, 3046, 3110, 3198,
    3199, 3315, 3316, 3317, 3328, 3481, 3482, 3483, 3567, 3792, 3820,
];

/**
 * NPCs that never take a step, whatever the source says, by id: the Dagannoth Kings' Spinolyps and the water they hide in. 244
 * of them in 14 recordings of the lair, 982 updates, and not one step, where Rex took 217. And the rocks and boulders that are rock
 * crabs, giant ones and rock lobsters asleep: 543 of 543 came into view on the same tile (rock-crabs.plugin.ts); and Waterbirth's
 * eggs (dagannoth-eggs.plugin.ts). And in the Haunted Mine, whose list has no word of it: the pickaxes and corpses that lie asleep, the cranes,
 * the key and the boss's carts, none of which took a step in three recordings (rsprox 1149, 1768, 1846), though a sleeper
 * once woken lies down again where it then is; and the four carts upstairs, which leave their end of the rails only along them, with the quest.
 * And the supports that hold up the doors on the way under Waterbirth Island (door-supports.plugin.ts).
 */
export const STANDS_STILL: ReadonlySet<number> = new Set([
    // The target of Spirits of the Elid, hung on its wall (OSRS 1788)
    3049,
    1266,
    1268,
    1537,
    1538,
    1542,
    1543,
    1544,
    1545,
    1546,
    1547,
    1548,
    2440,
    2443,
    2446,
    2449,
    2453,
    2886,
    2890,
    2891,
    2892,
    2893,
    2894,
    2895,
    2896,
    ...AT_THEIR_POSTS,
]);

/**
 * How far those go whom OSRS's recordings show roaming farther than the source's default: the fighters north of the Tree Gnome Village. They
 * are numbered in the order they are put down, the same in three worlds, so each can be followed to his own spawn: 501 times seen in recordings
 * 4005, 3279, 821, 822, 1698 and 1694, never more than 19 tiles from it (place-battlefield.md).
 */
export const ROAMS: ReadonlyMap<number, number> = new Map([2245, 2246, 2247, 2248, 2249, 2250, 2251, 2252].map(id => [id, 20]));

/**
 * How far an NPC wanders from its spawn: 2004scape's `wanderrange` (5 when unset), and none at all for a type that
 * may not move (`moverestrict=nomove`: shopkeepers, guards at their posts), as 2004scape's random walk skips them. Nor does
 * a fishing spot, the few without that flag included: none takes a step in OSRS's recordings; they come up somewhere else.
 */
export const wanderOf = (props: Record<string, string>): number =>
    props.moverestrict === 'nomove' || props.name === 'Fishing spot' ? 0 : props.wanderrange !== undefined ? Number(props.wanderrange) : 5;

/**
 * The source's slips of the pen among its ground items: the id it gives on a tile, and what lies there, each with its source.
 */
const MISTYPED: readonly { id: number; at: { x: number; y: number; level: number }; meant: number; source: string }[] = [
    {
        id: 155,
        at: { x: 2714, y: 3478, level: 0 },
        meant: 1550,
        source: 'garlic, not a dose of fishing potion: "another building in which someone has carelessly left some garlic", right next to the seers\' house (Jagex\'s manual, 2 November 2006); the OSRS wiki has it on this tile',
    },
];

/** The item a source's placement means: the id it gives, but for its known slips. */
export const itemMeant = (id: number, at: { x: number; y: number; level: number }): number =>
    MISTYPED.find(slip => slip.id === id && slip.at.x === at.x && slip.at.y === at.y && slip.at.level === at.level)?.meant ?? id;

/**
 * Things of quests that lay on the ground in the source's game of May 2006 and are objects of the 435's map, shown at some stages of
 * their quest alone: the source's id and tile, and the object.
 */
const BECAME_OBJECTS: readonly { id: number; at: { x: number; y: number; level: number }; object: string }[] = [
    { id: 0, at: { x: 2567, y: 3444, level: 2 }, object: 'the dwarf remains: 0, there at 3 of varp 0, Dwarf Cannon' },
    { id: 699, at: { x: 3374, y: 9747, level: 0 }, object: "the Dig Site's stone tablet: 17369 beside it, there at 0 of varbit 2548" },
    { id: 699, at: { x: 3374, y: 9811, level: 0 }, object: "the Dig Site's stone tablet: 17369 beside it, there at 0 of varbit 2548" },
];

/** Whether what the source lays on a tile is an object of the 435's map instead. */
export const isObjectNow = (id: number, at: { x: number; y: number; level: number }): boolean =>
    BECAME_OBJECTS.some(thing => thing.id === id && thing.at.x === at.x && thing.at.y === at.y && thing.at.level === at.level);

/** Why a ground item placement is left out. */
export type ItemExclusion =
    | { reason: 'object' }
    | { reason: 'id' }
    | { reason: 'key' }
    | { reason: 'near-hand-spawn' }
    | { reason: 'floor' };

export interface ItemPlacementFacts {
    /** It has become an object of the map (`isObjectNow`). */
    objectNow: boolean;
    /** The source's name for the object, and the 435 item's of the same id. */
    nameSource: string | null;
    name435: string | null;
    /** Whether the source's object and the 435 item of the id have the same inventory model: renamed, not another item. */
    sameModel: boolean;
    /** Whether our registry has a key for the id. */
    hasKey: boolean;
    /** A hand-placed spawn of the same item within a tile, on the same level. */
    handSpawnNear: boolean;
    /** The 435 map's floor blocks the tile and the source's map does not: the area changed since. */
    floorChanged: boolean;
}

/**
 * Items renamed and redrawn between the source and 435, so that neither name nor model tells they are the same: what the source calls
 * them, by the 435's name. OSRS has every pile of the three on the source's tiles.
 *
 * - Plain bolts became bronze ones with the crossbows of July 2006. Jagex's manual of 2 November 2006 still has them in the houses west
 *   of the Rusty Anchor.
 * - The gnomes' ready-made cocktails: one by the glider on Karamja, one in Brimstail's cave.
 */
const REDRAWN: ReadonlyMap<string, string> = new Map([
    ['bronze bolts', 'bolts'],
    ["premade burb' sp.", 'blurberry special'],
    ["premade choc s'dy", 'choc saturday'],
]);

/** Whether the 435 item of the id is the source's object renamed: another name, and the same inventory model or a known redrawing. */
export const itemRenamed = ({ name435, nameSource, sameModel }: ItemPlacementFacts): boolean => {
    const [ours, theirs] = [name435?.toLowerCase(), nameSource?.toLowerCase()];
    return !!ours && !!theirs && ours !== theirs && (sameModel || REDRAWN.get(ours) === theirs);
};

/**
 * Why a ground item placement is left out, or null when it is imported: an object of the map by now, an id that is another item in 435 (another
 * name and model, or none), one with no key, a hand-placed spawn of the item beside it, or a floor that changed. A
 * tile that scenery stands on is fine: items lie on tables.
 */
export const itemExclusionOf = (facts: ItemPlacementFacts): ItemExclusion | null => {
    if (facts.objectNow) {
        return { reason: 'object' };
    }
    const sameName = !!facts.name435 && !!facts.nameSource && facts.name435.toLowerCase() === facts.nameSource.toLowerCase();
    if (!sameName && !itemRenamed(facts)) {
        return { reason: 'id' };
    }
    if (!facts.hasKey) {
        return { reason: 'key' };
    }
    if (facts.handSpawnNear) {
        return { reason: 'near-hand-spawn' };
    }
    if (facts.floorChanged) {
        return { reason: 'floor' };
    }
    return null;
};
