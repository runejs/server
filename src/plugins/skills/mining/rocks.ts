/**
 * The 435's mineable rocks, from Lost City 377's `skill_mining/configs/mine.dbrow` (ore names, levels, experience,
 * `rock_successchance`, `rock_respawnrate`) and the `next_loc_stage_mining` params in `_unpack/377/all.loc` (what each
 * rock empties to). Lost City's loc ids are ours. Ids here are literal cache ids kept with the feature, as woodcutting
 * keeps its trees, not pulled from the engine's `objectIds` lists.
 *
 * NEEDS-SOURCE (review NS-MN-1): the 2005 retextured rocks and the 435-only rock groups. Lost City maps the ore of
 * 9708-9722 and 11183-11191 but sends them to 4027/4028 ("Pile of Rock", itself mineable) or to 450, which looks
 * wrong, so they are not mineable here until the true empty form is known. The rocks in `UNSOURCED` were mineable
 * before the review with an ore and an empty id of unknown origin; they keep both, awaiting a source.
 *
 * NEEDS-SOURCE (NS-MN-4): the Desert Quarry's granite and sandstone (January 2006), limestone and the Tai Bwo Wannai
 * gem rocks have no Lost City script; their loc ids, odds and lines are unknown, so they are not here.
 */

/** How the rock is mined, after Lost City's labels in `mining.rs2`. */
export type RockKind =
    /** `get_ore_normal`: a gem roll then an ore roll; the ore empties the rock. */
    | 'normal'
    /**
     * `get_ore_fast` (iron): as normal. Lost City differs only in leaving out the one-tick stall after the ore that
     * normal rocks take (`p_delay(0)`, from a 2022 OSRS update); that stall awaits a source for 2006 (NS-MN-7) and is
     * not built, so the two run alike here.
     */
    | 'fast'
    /** `get_ore_essence`: every roll yields, the rock never empties, no gem roll and no line in the chatbox. */
    | 'essence'
    /** `get_ore_gem_rock`: the roll yields a gem from the gem rock table, and empties the rock. */
    | 'gem';

export interface Rock {
    /** Lost City's `ore_name`: "You manage to mine some <name>.", "This rock contains <name>." */
    oreName: string;
    kind: RockKind;
    /** Full rock id to the rock it empties to, or null for a rock that never empties. */
    objects: ReadonlyMap<number, number | null>;
    /** Item key of what a roll yields; null for the gem rock, whose gem comes from its own table. */
    ore: string | null;
    level: number;
    experience: number;
    /** `stat_random` odds out of 256 at Mining level 1 and at level 99. */
    odds: readonly [number, number];
    /** Ticks the rock stays empty on an empty world, before {@link respawnTicks} scales it. */
    respawn: number;
}

/** The empty rocks, Lost City's `rocks1`, `plainrock1_alt`, `rocks2` and `rocks3` (`mining_rock_empty`). */
export const ROCKS1 = 450;
export const ROCKS2 = 452;
const EMPTY_ROCKS: readonly number[] = [ROCKS1, 451, ROCKS2, 453];

/** A classic pair: the first empties to `rocks1`, the second to `rocks2`, as their models (rock1, rock2) do. */
const pair = (first: number, second: number): Array<[number, number]> => [
    [first, ROCKS1],
    [second, ROCKS2],
];

/**
 * Rocks of unknown origin, mineable before the review: full id, empty id. NEEDS-SOURCE (NS-MN-1) for both ids, and
 * for the ore of all but 11930-11935 (coal and tin in Lost City, whose empties there are 4027/4028/450). 11597 and
 * 14092 sit among tin rocks numbered 1195x and 1490x and may be typos for 11957 and 14902.
 */
const UNSOURCED = {
    clay: [
        [14904, 14896],
        [14905, 14897],
    ],
    copper: [
        [11960, 11555],
        [11961, 11556],
        [11962, 11557],
        [11936, 11552],
        [11937, 11553],
        [11938, 11554],
        [14906, 14898],
        [14907, 14899],
        [14856, 14832],
        [14857, 14833],
        [14858, 14834],
    ],
    tin: [
        [11597, 11555],
        [11958, 11556],
        [11959, 11557],
        [11933, 11552],
        [11934, 11553],
        [11935, 11554],
        [14092, 14894],
        [14903, 14895],
    ],
    iron: [
        [11954, 11555],
        [11955, 11556],
        [11956, 11557],
        [14900, 14892],
        [14901, 14893],
        [14913, 14915],
        [14914, 14916],
    ],
    coal: [
        [11963, 11555],
        [11964, 11556],
        [11965, 11557],
        [11930, 11552],
        [11931, 11553],
        [11932, 11554],
        [14850, 14832],
        [14851, 14833],
        [14852, 14834],
    ],
    silver: [
        [11948, 11555],
        [11949, 11556],
        [11950, 11557],
    ],
    gold: [
        [11951, 11555],
        [11952, 11556],
        [11953, 11557],
    ],
    mithril: [
        [11945, 11555],
        [11946, 11556],
        [11947, 11557],
        [11942, 11552],
        [11943, 11553],
        [11944, 11554],
        [14853, 14832],
        [14854, 14833],
        [14855, 14834],
    ],
    adamantite: [
        [11939, 11552],
        [11940, 11553],
        [11941, 11554],
        [14862, 14832],
        [14863, 14833],
        [14864, 14834],
    ],
    runite: [
        [14859, 14832],
        [14860, 14833],
        [14861, 14834],
    ],
} satisfies Record<string, Array<[number, number]>>;

const ore = (
    oreName: keyof typeof UNSOURCED,
    classic: [number, number],
    oreItem: string,
    level: number,
    experience: number,
    odds: [number, number],
    respawn: number,
    kind: RockKind = 'normal',
): Rock => ({
    oreName,
    kind,
    objects: new Map([...pair(...classic), ...UNSOURCED[oreName]]),
    ore: oreItem,
    level,
    experience,
    odds,
    respawn,
});

export const ROCKS: readonly Rock[] = [
    ore('clay', [2108, 2109], 'rs:clay', 1, 5, [128, 400], 6),
    ore('copper', [2090, 2091], 'rs:copper_ore', 1, 17.5, [128, 400], 10),
    ore('tin', [2094, 2095], 'rs:tin_ore', 1, 17.5, [128, 400], 10),
    ore('iron', [2092, 2093], 'rs:iron_ore', 15, 35, [96, 350], 20, 'fast'),
    ore('silver', [2100, 2101], 'rs:silver_ore', 20, 40, [25, 200], 200),
    ore('coal', [2096, 2097], 'rs:coal', 30, 50, [16, 100], 100),
    ore('gold', [2098, 2099], 'rs:gold_ore', 40, 65, [7, 75], 200),
    ore('mithril', [2102, 2103], 'rs:mithril_ore', 55, 80, [5, 50], 400),
    ore('adamantite', [2104, 2105], 'rs:adamantite_ore', 70, 95, [2, 25], 800),
    ore('runite', [2106, 2107], 'rs:runite_ore', 85, 125, [1, 18], 2400),
    {
        // Lost City marks these odds a guess from limestone's; the review (MN-7) takes them
        oreName: 'blurite',
        kind: 'normal',
        objects: new Map([[2110, ROCKS2]]),
        ore: 'rs:blurite_ore',
        level: 10,
        experience: 17.5,
        odds: [95, 350],
        respawn: 80,
    },
    {
        // Shilo Village's gem rock; a charged glory triples both odds (see `gemRockOdds`)
        oreName: 'gems',
        kind: 'gem',
        objects: new Map([[2111, ROCKS2]]),
        ore: null,
        level: 40,
        experience: 65,
        odds: [28, 70],
        respawn: 200,
    },
    {
        // The Rune Essence mine's rock. Lost City's `ore_name` is "rune stones"
        oreName: 'rune stones',
        kind: 'essence',
        objects: new Map([[2491, null]]),
        ore: 'rs:rune_essence',
        level: 1,
        experience: 5,
        odds: [256, 256],
        respawn: 0,
    },
];

/** Pure essence instead of rune essence from this base Mining level, on a members' world (`get_ore_essence`). */
export const PURE_ESSENCE = { item: 'rs:pure_essence', level: 30 } as const;

export const rockFor = (objectId: number): Rock | undefined => ROCKS.find(rock => rock.objects.has(objectId));

/**
 * Every empty rock: Lost City's four, and the empty forms of the unsourced rocks. "Mine" and "Prospect" stay on them.
 */
export const emptyRockIds = (): number[] => [
    ...new Set([...EMPTY_ROCKS, ...ROCKS.flatMap(rock => [...rock.objects.values()].filter((id): id is number => id !== null))]),
];

export const isEmptyRock = (objectId: number): boolean => emptyRockIds().includes(objectId);

export const rockIds = (): number[] => ROCKS.flatMap(rock => [...rock.objects.keys()]);

/** The most players `scale_by_playercount` counts. */
const PLAYER_CAP = 2000;

/**
 * Lost City's `scale_by_playercount`: a respawn shortens as the world fills, to half at 2000 players and beyond,
 * `base * (4000 - players) / 4000` in whole ticks.
 */
export const respawnTicks = (base: number, players: number): number => Math.floor((base * (4000 - Math.min(players, PLAYER_CAP))) / 4000);

/**
 * Family Crest: the gold rocks in the crest mine under Witchaven are ordinary gold rocks that give perfect gold ore
 * (Lost City's `crest_perfect_mine_lower_bound`/`upper_bound`, 0_42_151_48_20 to 0_42_151_52_29, tested against the
 * player's tile).
 */
export const CREST_MINE = { minX: 2736, maxX: 2740, minY: 9684, maxY: 9693, level: 0 } as const;
export const PERFECT_GOLD_ORE = 'rs:perfect_gold_ore';

export const inCrestMine = (at: { x: number; y: number; level: number }): boolean =>
    at.level === CREST_MINE.level &&
    at.x >= CREST_MINE.minX &&
    at.x <= CREST_MINE.maxX &&
    at.y >= CREST_MINE.minY &&
    at.y <= CREST_MINE.maxY;
