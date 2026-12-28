/**
 * The 435's mineable rocks, from Lost City 377's `skill_mining/configs/mine.dbrow` (ore names, levels, experience,
 * `rock_successchance`, `rock_respawnrate`) and the `next_loc_stage_mining` params in `_unpack/377/all.loc` (what each
 * rock empties to). Lost City's loc ids are ours. Ids here are literal cache ids kept with the feature, as woodcutting
 * keeps its trees, not pulled from the engine's `objectIds` lists.
 *
 * The 2005 rocks and the 435's own are read from the cache: a rock's vein colour names its ore, and its empty form is the
 * rock of the same stone and shape without a vein (`rocks.test.ts` checks every one). Lost City names the ore of
 * 9708-9722 and 11183-11191 alike, but empties them to 4027/4028, which stand in the limestone quarry as rocks of their
 * own.
 *
 * Sandstone, granite and limestone, which Lost City lacks, are OSRS's: its recordings (3162, 3165) and its wiki.
 *
 * The gem-rich rock the jungle round Tai Bwo Wannai hides gives three gems with Shilo Village's own lines (film BnpIKA5_dXQ, 13 March 2007, 7:55).
 *
 * UNVERIFIED (CW-98): that its odds are Shilo Village's too, and how long a rock begun stays. A long recording would settle both.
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
    /** Ticks the rock stays empty on an empty world, before `respawnTicks` (skill-util/respawn.ts) scales it. */
    respawn: number;
    /** The smaller pieces, rolled for in turn when the one above does not come. */
    smaller?: ReadonlyArray<Pick<Rock, 'odds' | 'experience'> & { ore: string }>;
    /** "You manage to quarry some <name>." */
    quarried?: boolean;
    /** Ticks until the rock is whole again after a piece from each object, however full the world. */
    wholeAfter?: ReadonlyMap<number, number>;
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

/** Rocks numbered in a row, each emptying to the empty rock of its shape, numbered in a row too. */
const run = (rock: number, empty: number, count = 3): Array<[number, number]> =>
    Array.from({ length: count }, (_, shape): [number, number] => [rock + shape, empty + shape]);

/** Three rocks of the Crafting Guild's stone, whose empty forms are not in a row. */
const guild = (rock: number): Array<[number, number]> => [
    [rock, 9736],
    [rock + 1, 9737],
    [rock + 2, 11165],
];

/** The veins in the walls of the Abandoned Mine (Haunted Mine), in three shapes; 4994 to 4996 are the three with nothing in them. */
const vein = (first: number): Array<[number, number]> => run(first, 4994);

/** The rocks since 2005, by ore: each run is one stone's two or three shapes. */
const RETEXTURED = {
    clay: [[9711, 9723], [9712, 9724], [9713, 9725], [10949, 10945], ...guild(11189), ...run(14904, 14896, 2), ...vein(12941)],
    copper: [
        ...vein(4976),
        ...run(9708, 9723),
        ...run(11936, 11552),
        ...run(11960, 11555),
        ...run(14906, 14898, 2),
        ...run(18991, 19003),
        ...run(19006, 19009),
    ],
    tin: [
        ...vein(4979),
        ...run(9714, 9723),
        ...run(11933, 11552),
        ...run(11957, 11555),
        ...run(14902, 14894, 2),
        ...run(18994, 19003),
        ...run(19024, 19027),
    ],
    iron: [
        ...vein(4982),
        ...run(6943, 6947, 2),
        ...run(9717, 9723),
        ...run(11954, 11555),
        ...run(14856, 14832),
        ...run(14900, 14892, 2),
        ...run(14913, 14915, 2),
        ...run(19000, 19003),
    ],
    silver: [
        ...run(6945, 6947, 2),
        ...guild(11186),
        // UNVERIFIED (MN-1): silver from the vein alone, a pale grey (7366) next to silver's (74) that no other rock has.
        // The ore list of the mine they stand in, near 2485,4377, would settle it
        ...run(11948, 11555),
        ...run(15579, 15582),
        ...run(16998, 17007),
        ...run(17385, 17388),
    ],
    coal: [
        ...vein(4985),
        [10948, 10944],
        ...run(11930, 11552),
        ...run(11963, 11555),
        ...run(14850, 14832),
        ...run(15246, 15249),
        ...run(18997, 19003),
    ],
    gold: [...run(9720, 9723), ...guild(11183), ...run(11951, 11555), ...run(15576, 15582), ...run(17001, 17007)],
    mithril: [...vein(4988), ...run(11942, 11552), ...run(11945, 11555), ...run(14853, 14832), ...run(19012, 19015)],
    adamantite: [...vein(4991), ...run(11939, 11552), ...run(14862, 14832), ...run(19018, 19021)],
    runite: run(14859, 14832),
} satisfies Record<string, Array<[number, number]>>;

/** Empty rocks that stand on the map as they are, beside full ones of their stone. */
const STANDING_EMPTY = [18952, 18953, 18954];

const ore = (
    oreName: keyof typeof RETEXTURED,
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
    objects: new Map([...pair(...classic), ...RETEXTURED[oreName]]),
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
        // UNVERIFIED (MR-15): the odds, a guess of Lost City's from limestone's. OSRS's own, or a long recording, would settle them
        oreName: 'blurite',
        kind: 'normal',
        // Three shapes of one stone. Lost City empties 2110 to the plain `rocks2`; the cache has its own empty form
        objects: new Map([...run(10583, 10585, 2), [2110, 10587]]),
        ore: 'rs:blurite_ore',
        level: 10,
        experience: 17.5,
        odds: [95, 350],
        respawn: 80,
    },
    {
        // Shilo Village's gem rock, and the 435's own three; a charged glory triples both odds (see `gemRockOdds`)
        oreName: 'gems',
        kind: 'gem',
        objects: new Map([[2111, ROCKS2], ...run(17004, 17007)]),
        ore: null,
        level: 40,
        experience: 65,
        odds: [28, 70],
        respawn: 200,
    },
    {
        // Tai Bwo Wannai's: a gem from each of its three stages, and then the stump of the jungle that hid it
        oreName: 'gems',
        kind: 'gem',
        objects: new Map([
            [9030, 9031],
            [9031, 9032],
            [9032, 9014],
        ]),
        ore: null,
        level: 40,
        experience: 65,
        odds: [28, 70],
        respawn: 150,
        wholeAfter: new Map([
            [9030, 200],
            [9031, 200],
            [9032, 150],
        ]),
    },
    {
        // UNVERIFIED (QU-1): the odds, and the ticks until the rock is whole, for this rock and the next two. They are
        // OSRS's; no source of 2006 has any. So are, by the other rocks' pattern, the lines for a full pack, a level too
        // low and Prospect, and limestone's for a piece. A video of 2006-07 of the quarry would settle them
        oreName: 'sandstone',
        kind: 'fast',
        objects: new Map([[10946, 10944]]),
        ore: 'rs:sandstone_10kg',
        level: 35,
        experience: 60,
        odds: [4, 50],
        respawn: 9,
        smaller: [
            { ore: 'rs:sandstone_5kg', experience: 50, odds: [8, 75] },
            { ore: 'rs:sandstone_2kg', experience: 40, odds: [16, 100] },
            { ore: 'rs:sandstone_1kg', experience: 30, odds: [25, 200] },
        ],
        quarried: true,
        wholeAfter: new Map([[10946, 9]]),
    },
    {
        oreName: 'granite',
        kind: 'fast',
        objects: new Map([[10947, 10945]]),
        ore: 'rs:granite:5kg',
        level: 45,
        experience: 75,
        odds: [6, 64],
        respawn: 9,
        smaller: [
            { ore: 'rs:granite:2kg', experience: 60, odds: [8, 75] },
            { ore: 'rs:granite', experience: 50, odds: [16, 100] },
        ],
        quarried: true,
        wholeAfter: new Map([[10947, 9]]),
    },
    {
        // The rocks of the prison under the Desert Mining Camp, of which its guard wants fifteen (The Tourist Trap; Lost City's odds and wait)
        oreName: 'rock',
        kind: 'fast',
        objects: new Map([[2704, ROCKS1]]),
        ore: 'rs:rock:1855',
        level: 1,
        experience: 1,
        odds: [128, 400],
        respawn: 30,
    },
    {
        // Three pieces to a rock. Level 10 is Tip.It's guide's (October 2006) and OSRS's; other pages of 2006 say 1
        oreName: 'limestone',
        kind: 'normal',
        objects: new Map([
            [4027, 4028],
            [4028, 4029],
            [4029, 4030],
        ]),
        ore: 'rs:limestone',
        level: 10,
        experience: 26.5,
        odds: [95, 350],
        respawn: 9,
        wholeAfter: new Map([
            [4027, 39],
            [4028, 19],
            [4029, 9],
        ]),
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

/** Every empty rock: Lost City's four, the empty forms of the later rocks, and those that stand empty. */
export const emptyRockIds = (): number[] => [
    ...new Set([
        ...EMPTY_ROCKS,
        ...STANDING_EMPTY,
        // Not the limestone rock with a piece or two left, which another piece leaves
        ...ROCKS.flatMap(rock => [...rock.objects.values()].filter((id): id is number => id !== null && !rock.objects.has(id))),
    ]),
];

export const isEmptyRock = (objectId: number): boolean => emptyRockIds().includes(objectId);

export const rockIds = (): number[] => ROCKS.flatMap(rock => [...rock.objects.keys()]);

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
