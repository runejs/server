import { randomBetween } from '@engine/util/rng';

/**
 * What a bird's nest holds, kept apart from the plugin so tests and the harness can read the tables without
 * loading the game's item definitions.
 *
 * Which nest fell out of the tree already decided what it holds (see `rollBirdsNestType`): an egg of one colour,
 * seeds, or a ring. Seed and ring nests roll their contents here, through the seeded source so a scene replays.
 * The rings are the OSRS wiki's Bird nest (ring), out of 100. The seeds are the wiki's Bird nest (seeds, 2005-2019),
 * out of 1000, less the teak and mahogany seeds of 2017, whose 8 go to the acorn as in Lost City 377. Every item is a
 * data/config tag.
 */

export interface Weighted {
    item: string;
    weight: number;
    /** How many of it, one unless given. */
    amount?: number;
}

export const EMPTY_NEST = 'rs:birds_nest_empty';
export const RING_NEST = 'rs:birds_nest_ring';
/** The nests of seeds that Wyson the gardener gives, which fall from no tree. */
export const WYSONS_SEED_NEST = 'rs:bird_nest';

export const SEARCHABLE_NESTS = [
    'rs:birds_nest_red_egg',
    'rs:birds_nest_green_egg',
    'rs:birds_nest_blue_egg',
    'rs:birds_nest_seeds',
    RING_NEST,
    WYSONS_SEED_NEST,
] as const;

const EGG_IN_NEST: Record<string, string> = {
    'rs:birds_nest_red_egg': 'rs:birds_egg_red',
    'rs:birds_nest_green_egg': 'rs:birds_egg_green',
    'rs:birds_nest_blue_egg': 'rs:birds_egg_blue',
};

export const SEED_NEST_CONTENTS: readonly Weighted[] = [
    { item: 'rs:acorn', weight: 222 },
    { item: 'rs:apple_tree_seed', weight: 170 },
    { item: 'rs:willow_seed', weight: 135 },
    { item: 'rs:banana_tree_seed', weight: 108 },
    { item: 'rs:orange_tree_seed', weight: 85 },
    { item: 'rs:curry_tree_seed', weight: 68 },
    { item: 'rs:maple_seed', weight: 54 },
    { item: 'rs:pineapple_seed', weight: 42 },
    { item: 'rs:papaya_tree_seed', weight: 34 },
    { item: 'rs:yew_seed', weight: 27 },
    { item: 'rs:palm_tree_seed', weight: 22 },
    { item: 'rs:calquat_tree_seed', weight: 17 },
    { item: 'rs:spirit_seed', weight: 11 },
    { item: 'rs:magic_seed', weight: 5 },
];

/**
 * The seeds of Wyson's nests, "cheap seeds" by Jagex's own name for them: out of 1000, as the OSRS wiki has the nest he gave from
 * 7 March 2006 to February 2016 (Bird nest (Wyson, 2006-2016)). The RuneScape wiki's table for the same item is this one, but that
 * mushroom spores and evil turnips, which came after ours, stand in the place of the potatoes and onions.
 */
export const WYSONS_NEST_CONTENTS: readonly Weighted[] = [
    { item: 'rs:potato_seed', weight: 200, amount: 14 },
    { item: 'rs:sweetcorn_seed', weight: 120, amount: 3 },
    { item: 'rs:tomato_seed', weight: 110, amount: 6 },
    { item: 'rs:cabbage_seed', weight: 100, amount: 9 },
    { item: 'rs:onion_seed', weight: 100, amount: 11 },
    { item: 'rs:limpwurt_seed', weight: 100, amount: 2 },
    { item: 'rs:strawberry_seed', weight: 90, amount: 3 },
    { item: 'rs:watermelon_seed', weight: 90, amount: 2 },
    { item: 'rs:acorn', weight: 30 },
    { item: 'rs:ranarr_seed', weight: 20 },
    { item: 'rs:willow_seed', weight: 20 },
    { item: 'rs:maple_seed', weight: 10 },
    { item: 'rs:yew_seed', weight: 8 },
    { item: 'rs:magic_seed', weight: 1 },
    { item: 'rs:spirit_seed', weight: 1 },
];

/**
 * What the player is told they took, for a seed: OSRS's words, recorded for the acorn and the willow, apple, maple, curry,
 * banana, pineapple, orange, yew, papaya and spirit seeds. An egg or a ring is taken in silence (Lost City 377).
 */
export const SEED_TAKEN: Record<string, string> = {
    'rs:acorn': 'an acorn',
    'rs:apple_tree_seed': 'an apple tree seed',
    'rs:willow_seed': 'a willow tree seed',
    'rs:banana_tree_seed': 'a banana tree seed',
    'rs:orange_tree_seed': 'an orange tree seed',
    'rs:curry_tree_seed': 'a curry tree seed',
    'rs:maple_seed': 'a maple tree seed',
    'rs:pineapple_seed': 'a pineapple plant seed',
    'rs:papaya_tree_seed': 'a papaya tree seed',
    'rs:yew_seed': 'a yew tree seed',
    'rs:spirit_seed': 'a Spirit Tree seed',
    // UNVERIFIED (MF-25): these three are not recorded. Lost City 377 has the palm and magic ones; the calquat's is the pattern
    'rs:palm_tree_seed': 'a palm tree seed',
    'rs:magic_seed': 'a Magic Tree seed',
    'rs:calquat_tree_seed': 'a calquat tree seed',
    // UNVERIFIED (WL-4): the seeds only Wyson's nests hold, by the pattern of the others. A film or recording of one searched would settle it
    'rs:potato_seed': 'some potato seeds',
    'rs:sweetcorn_seed': 'some sweetcorn seeds',
    'rs:tomato_seed': 'some tomato seeds',
    'rs:cabbage_seed': 'some cabbage seeds',
    'rs:onion_seed': 'some onion seeds',
    'rs:limpwurt_seed': 'some limpwurt seeds',
    'rs:strawberry_seed': 'some strawberry seeds',
    'rs:watermelon_seed': 'some watermelon seeds',
    'rs:ranarr_seed': 'a ranarr seed',
};

export const RING_NEST_CONTENTS: readonly Weighted[] = [
    { item: 'rs:sapphire_ring', weight: 40 },
    { item: 'rs:gold_ring', weight: 35 },
    { item: 'rs:emerald_ring', weight: 15 },
    { item: 'rs:ruby_ring', weight: 9 },
    { item: 'rs:diamond_ring', weight: 1 },
];

export const pickWeighted = (table: readonly Weighted[]): Weighted => {
    const total = table.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = randomBetween(1, total);
    for (const entry of table) {
        roll -= entry.weight;
        if (roll <= 0) {
            return entry;
        }
    }
    return table[table.length - 1];
};

/**
 * What a searched nest yields, by the nest's own config id; null for a nest that holds nothing.
 */
export const nestContents = (nestConfigId: string): { item: string; amount?: number } | null => {
    if (nestConfigId in EGG_IN_NEST) {
        return { item: EGG_IN_NEST[nestConfigId] };
    }
    if (nestConfigId === 'rs:birds_nest_seeds') {
        return pickWeighted(SEED_NEST_CONTENTS);
    }
    if (nestConfigId === RING_NEST) {
        return pickWeighted(RING_NEST_CONTENTS);
    }
    if (nestConfigId === WYSONS_SEED_NEST) {
        return pickWeighted(WYSONS_NEST_CONTENTS);
    }
    return null;
};
