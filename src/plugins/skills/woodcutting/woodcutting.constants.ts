import { gameId } from '@engine/config/item-keys';
import { soundIds } from '@engine/world/config/sound-ids';

/**
 * Woodcutting as it stood in late 2006 (revision 435): the axes, the trees and the numbers that tie them together.
 *
 * Ids here are literal cache ids kept with the feature, not pulled from the global `@engine/world/config` id lists
 * (which are being retired). The axe ids match the `rs:*_axe` entries in `data/config/items/equipment/hatchets.json`
 * and the item names in the cache; the tree and stump ids are the map objects the client renders. Unit tests read
 * these directly, so they must stay literal.
 *
 * Success is rolled once per swing (see `chance.ts`). Each tree carries the odds a bronze axe has at level 1 (`low`)
 * and at level 99 (`high`), out of 256; every better axe scales both by its `speed`, which is what made the dragon
 * axe's August 2006 buff a real change independent of its level requirement.
 */

export interface Axe {
    /** Cache item id; matches an `rs:*_axe` tag in data/config. */
    itemId: number;
    /** Woodcutting level needed to swing it. */
    level: number;
    animationId: number;
    /** Success-rate multiplier relative to bronze, in quarters: 4 is bronze, 15 is dragon's 3.75. */
    speed: number;
}

export type Tool = 'axe' | 'machete';

export interface Tree {
    /** For messages and for the harness to find it by name. */
    name: string;
    /** Standing object id to the stump that replaces it, or null for a tree that never falls. */
    objects: Map<number, number | null>;
    /** What cuts it: an axe for timber, a machete for jungle. */
    tool: Tool;
    /** Item config id (data/config tag) of what a successful swing yields, or null for jungle that yields nothing. */
    logs: string | null;
    level: number;
    experience: number;
    /** Odds out of 256 of a log per swing with a bronze axe at level 1 and at level 99. */
    chance: { low: number; high: number };
    /** Ticks a stump stands before the tree regrows, chosen uniformly from the range. */
    respawn: { low: number; high: number };
    /** Probability that the tree falls after yielding a log. Normal trees always fall; the rest one time in eight. */
    fallChance: number;
}

/** A roll is made every four ticks, the length of the axe swing. */
export const CHOP_CYCLE_TICKS = 4;

/** Odds out of 256 that a successful swing also shakes a nest loose. */
export const NEST_CHANCE = 1 / 256;

/**
 * Lost City 377's woodcut.rs2: woodchop1 with every swing and tree_fall as the tree comes down (by their bytes our
 * 3037 and 2734; tree_fall is also recorded as a tree falls in OSRS).
 */
export const WOODCUTTING_SOUNDS = {
    CHOP: 'rs:sound/woodchop1',
    TREE_FALLS: 'rs:sound/tree_fall',
};

const AXE_SPEED = { BRONZE: 4, IRON: 6, STEEL: 8, BLACK: 9, MITHRIL: 10, ADAMANT: 12, RUNE: 14, DRAGON: 15 } as const;

/**
 * The axe item ids by name, for tests and callers that need one without scanning `AXES`.
 */
export const AXE_ITEM = {
    bronze: gameId('rs:bronze_axe'),
    iron: gameId('rs:iron_axe'),
    steel: gameId('rs:steel_axe'),
    black: gameId('rs:black_axe'),
    mithril: gameId('rs:mithril_axe'),
    adamant: gameId('rs:adamant_axe'),
    rune: gameId('rs:rune_axe'),
    dragon: gameId('rs:dragon_axe'),
};

/**
 * Best first: the first one the player has and can use is the one they swing.
 */
export const AXES: readonly Axe[] = [
    { itemId: gameId('rs:dragon_axe'), level: 61, animationId: 2846, speed: AXE_SPEED.DRAGON },
    { itemId: gameId('rs:rune_axe'), level: 41, animationId: 867, speed: AXE_SPEED.RUNE },
    { itemId: gameId('rs:adamant_axe'), level: 31, animationId: 869, speed: AXE_SPEED.ADAMANT },
    { itemId: gameId('rs:mithril_axe'), level: 21, animationId: 871, speed: AXE_SPEED.MITHRIL },
    { itemId: gameId('rs:black_axe'), level: 11, animationId: 873, speed: AXE_SPEED.BLACK },
    { itemId: gameId('rs:steel_axe'), level: 6, animationId: 875, speed: AXE_SPEED.STEEL },
    { itemId: gameId('rs:iron_axe'), level: 1, animationId: 877, speed: AXE_SPEED.IRON },
    { itemId: gameId('rs:bronze_axe'), level: 1, animationId: 879, speed: AXE_SPEED.BRONZE },
];

const ALWAYS = { low: 256, high: 256 };
const FALLS_EVERY_TIME = 1;
const FALLS_ONE_IN_EIGHT = 1 / 8;

// UNVERIFIED (MF-27): 3033, 3034, 14308 and 14309 here, and 3035 and 5902-5904 below, are named as trees and offer a chop, but no
// source says how they behave or what stump they leave: they are taken for ordinary ones.
/**
 * Standing tree object id to the stump that replaces it. Farming-patch trees share these names but are grown and
 * cleared by the Farming skill, so they are not here.
 */
const NORMAL_TREES: ReadonlyArray<[number, number]> = [
    [1276, 1342],
    [1277, 1343],
    [1278, 1342],
    [1279, 1345],
    [1280, 1343],
    [1315, 1342],
    [1316, 1355],
    [1318, 1355],
    [1319, 1355],
    [1330, 1355],
    [1331, 1355],
    [1332, 1355],
    [3033, 1345],
    [3034, 1345],
    [3879, 3880],
    [3881, 3880],
    [3882, 3880],
    [3883, 3884],
    [14308, 1342],
    [14309, 1342],
];

const DEAD_TREES: ReadonlyArray<[number, number]> = [
    [1282, 1348],
    [1283, 1347],
    [1284, 1345],
    [1285, 1349],
    [1286, 1351],
    [1289, 1353],
    [1290, 1354],
    [1291, 1353],
    [1365, 1352],
    [1383, 1358],
    [3035, 1347],
    [5902, 1347],
    [5903, 1351],
    [5904, 1351],
];

const withStumps = (pairs: ReadonlyArray<[number, number]>): Map<number, number | null> => new Map(pairs);
const noStump = (ids: readonly number[]): Map<number, number | null> => new Map(ids.map(id => [id, null] as [number, number | null]));

export const TREES: readonly Tree[] = [
    {
        name: 'Tree',
        objects: withStumps([...NORMAL_TREES, ...DEAD_TREES]),
        tool: 'axe',
        logs: 'rs:logs',
        level: 1,
        experience: 25,
        chance: { low: 64, high: 200 },
        respawn: { low: 27, high: 45 },
        fallChance: FALLS_EVERY_TIME,
    },
    {
        // Lost City's burnt_tree_table: the burnt dead tree gives charcoal, on the normal trees' chart
        name: 'Dead tree',
        objects: withStumps([[1384, 1359]]),
        tool: 'axe',
        logs: 'rs:charcoal',
        level: 1,
        experience: 25,
        chance: { low: 64, high: 200 },
        respawn: { low: 27, high: 45 },
        fallChance: FALLS_EVERY_TIME,
    },
    {
        name: 'Achey Tree',
        objects: withStumps([[2023, 3371]]),
        tool: 'axe',
        logs: 'rs:achey_logs',
        level: 1,
        experience: 25,
        chance: { low: 64, high: 200 },
        respawn: { low: 27, high: 45 },
        fallChance: FALLS_EVERY_TIME,
    },
    {
        name: 'Oak',
        objects: withStumps([[1281, 1355]]),
        tool: 'axe',
        logs: 'rs:oak_logs',
        level: 15,
        experience: 37.5,
        chance: { low: 32, high: 100 },
        respawn: { low: 50, high: 100 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Willow',
        objects: withStumps([
            [1308, 1344],
            [5551, 5554],
            [5552, 5554],
            [5553, 5554],
        ]),
        tool: 'axe',
        logs: 'rs:willow_logs',
        level: 30,
        experience: 67.5,
        chance: { low: 16, high: 50 },
        respawn: { low: 50, high: 100 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Teak',
        objects: withStumps([
            [9036, 9037],
            [15062, 9037],
        ]),
        tool: 'axe',
        logs: 'rs:teak_logs',
        level: 35,
        experience: 85,
        chance: { low: 15, high: 47 },
        respawn: { low: 100, high: 150 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Dramen tree',
        objects: noStump([1292]),
        tool: 'axe',
        logs: 'rs:dramen_branch',
        level: 36,
        experience: 0,
        chance: ALWAYS,
        respawn: { low: 0, high: 0 },
        fallChance: 0,
    },
    {
        name: 'Maple tree',
        objects: withStumps([
            [1307, 1344],
            [4674, 7400],
        ]),
        tool: 'axe',
        logs: 'rs:maple_logs',
        level: 45,
        experience: 100,
        chance: { low: 8, high: 25 },
        respawn: { low: 100, high: 200 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Hollow tree',
        objects: withStumps([
            [2289, 2310],
            [4060, 4061],
        ]),
        tool: 'axe',
        logs: 'rs:bark',
        level: 45,
        experience: 82.5,
        chance: { low: 8, high: 25 },
        respawn: { low: 27, high: 45 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Mahogany',
        objects: withStumps([[9034, 9035]]),
        tool: 'axe',
        logs: 'rs:mahogany_logs',
        level: 50,
        experience: 125,
        chance: { low: 8, high: 25 },
        respawn: { low: 150, high: 250 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Yew',
        objects: withStumps([[1309, 1357]]),
        tool: 'axe',
        logs: 'rs:yew_logs',
        level: 60,
        experience: 175,
        chance: { low: 4, high: 12 },
        respawn: { low: 167, high: 300 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
    {
        name: 'Magic tree',
        objects: withStumps([[1306, 1342]]),
        tool: 'axe',
        logs: 'rs:magic_logs',
        level: 75,
        experience: 250,
        chance: { low: 2, high: 6 },
        respawn: { low: 200, high: 500 },
        fallChance: FALLS_ONE_IN_EIGHT,
    },
];

/** The machete's cache item id; matches `rs:machete` in data/config. */
export const MACHETE_ITEM = 975;

// UNVERIFIED (MF-26): which of these are light, medium (20) or dense (35) jungle is not known, so all are light. A 2005-07
// video of the jungle, or OSRS's ids for it, would settle it.
/**
 * Karamja jungle, cut with a machete for Woodcutting experience and nothing else. The cache does not say which
 * jungle objects were light, medium or dense, so all of it is treated as light jungle (level 10, 32 xp). Jungle
 * trees leave the jungle stump; jungle bushes leave the ordinary tree stump the cache gives them.
 */
const JUNGLE: Tree = {
    name: 'Jungle Tree',
    objects: withStumps([
        [2887, 2891],
        [2889, 2891],
        [2890, 2891],
        [4818, 4819],
        [4820, 4819],
    ]),
    tool: 'machete',
    logs: null,
    level: 10,
    experience: 32,
    chance: { low: 64, high: 200 },
    respawn: { low: 27, high: 45 },
    fallChance: FALLS_EVERY_TIME,
};

const JUNGLE_BUSH: Tree = {
    name: 'Jungle Bush',
    objects: withStumps([
        [2892, 2891],
        [2893, 2891],
    ]),
    tool: 'machete',
    logs: null,
    level: 10,
    experience: 32,
    chance: { low: 64, high: 200 },
    respawn: { low: 27, high: 45 },
    fallChance: FALLS_EVERY_TIME,
};

export const ALL_TREES: readonly Tree[] = [...TREES, JUNGLE, JUNGLE_BUSH];

export const treeIds = (): number[] => ALL_TREES.flatMap(tree => [...tree.objects.keys()]);

export const treeFor = (objectId: number): Tree | undefined => ALL_TREES.find(tree => tree.objects.has(objectId));

export const axeFor = (itemId: number): Axe | undefined => AXES.find(axe => axe.itemId === itemId);
