import type { GnomeDish } from './gnome-screen';

/** What goes in beside the drink, and how somebody without it is told. */
export interface Garnish {
    item: string;
    called: string;
}

/**
 * The seven cocktails, as the cache's screen has them (436: levels, ingredients and pictures) and tip.it's guide of late 2006
 * (captures/tipit_2006/gnome_cuisine.txt: the same, with what garnishes each and the XP).
 */
export interface Cocktail extends GnomeDish {
    /** The whole of its XP; mixing it gives the first thirty (the OSRS wiki). */
    experience: number;
    /** In the shaker, and poured where it takes more than one step from there. */
    mixed: string;
    /** What is said once it is mixed. */
    toFinish: string;
    garnishes: Garnish[];
    /** Heated between the pouring and the end: before its garnish, or after it. */
    heated?: { poured: string; next: string; when: 'before' | 'after' };
    drink: string;
}

const GLASS = 'rs:wizard_blizzard:9489'; // aluft_coctail_glass_empty_dummy
const BLACK: Record<string, string> = {
    'rs:vodka': 'rs:unnamed_9491',
    'rs:gin': 'rs:unnamed_9491',
    'rs:whisky': 'rs:unnamed_9491',
    'rs:brandy': 'rs:unnamed_9491',
    'rs:lemon': 'rs:unnamed_9492',
    'rs:orange': 'rs:unnamed_9493',
    'rs:lime': 'rs:unnamed_9492', // the cache has none of its own
    'rs:equa_leaves': 'rs:unnamed_9494',
    'rs:bucket_of_milk': 'rs:unnamed_9495',
    'rs:dwellberries': 'rs:unnamed_9496',
    'rs:pineapple': 'rs:unnamed_9497',
    'rs:chocolate_bar': 'rs:unnamed_9507',
};
const uses = (...of: [item: string, amount: number, picture: number][]) =>
    of.map(([item, amount, picture]) => ({ item, amount, picture, black: BLACK[item] }));

const LEMON_SLICE = { item: 'rs:lemon_slices', called: 'a slice of lemon' };
const LEMON_CHUNKS = { item: 'rs:lemon_chunks', called: 'lemon chunks' };
const ORANGE_SLICE = { item: 'rs:orange_slices', called: 'a slice of orange' };
const ORANGE_CHUNKS = { item: 'rs:orange_chunks', called: 'orange chunks' };
const LIME_SLICE = { item: 'rs:lime_slices', called: 'a slice of lime' };
const LIME_CHUNKS = { item: 'rs:lime_chunks', called: 'lime chunks' };
const PINEAPPLE_CHUNKS = { item: 'rs:pineapple_chunks', called: 'pineapple chunks' };
const EQUA_LEAVES = { item: 'rs:equa_leaves', called: 'equa leaves' };
const CREAM = { item: 'rs:pot_of_cream', called: 'a pot of cream' };
const CHOCOLATE_DUST = { item: 'rs:chocolate_dust', called: 'chocolate dust' };

const POUR = 'You just need to pour this into an empty cocktail glass and';

/**
 * The words of the first four after mixing, "You pour the cocktail and add the finishing touches." and the refusals over lime are
 * on film (28 May 2007, YouTube cC26OwAULXM).
 */
// UNVERIFIED (MT-44): the words after mixing the other three, made after those four and what the cache's examines and the
// cocktail guide say of them; how the lack of a glass, and of any garnish but lime, is told; that a black one clicked does nothing;
// and that mixing and pouring have no animation or sound. A film of each mixed would settle them.
export const COCKTAILS: Cocktail[] = [
    {
        button: 111,
        level: 18,
        experience: 110,
        picture: 'rs:wizard_blizzard:9508',
        black: GLASS,
        ingredients: uses(['rs:vodka', 2, 92], ['rs:gin', 1, 93], ['rs:orange', 1, 94], ['rs:lime', 1, 95], ['rs:lemon', 1, 96]),
        mixed: 'rs:mixed_blizzard',
        toFinish: `${POUR} garnish with diced pineapple and a sliced lime before serving.`,
        garnishes: [PINEAPPLE_CHUNKS, LIME_SLICE],
        drink: 'rs:wizard_blizzard',
    },
    {
        button: 91,
        level: 20,
        experience: 120,
        picture: 'rs:short_green_guy:9510',
        black: GLASS,
        ingredients: uses(['rs:vodka', 1, 105], ['rs:lime', 3, 106]),
        mixed: 'rs:mixed_sgg',
        toFinish: `${POUR} garnish with a sliced lime and Equa leaves before serving.`,
        garnishes: [LIME_SLICE, EQUA_LEAVES],
        drink: 'rs:short_green_guy',
    },
    {
        button: 104,
        level: 6,
        experience: 50,
        picture: 'rs:fruit_blast:9514',
        black: GLASS,
        ingredients: uses(['rs:pineapple', 1, 112], ['rs:lemon', 1, 113], ['rs:orange', 1, 114]),
        mixed: 'rs:mixed_blast',
        toFinish: `${POUR} garnish with sliced lemon before serving.`,
        garnishes: [LEMON_SLICE],
        drink: 'rs:fruit_blast',
    },
    {
        button: 120,
        level: 8,
        experience: 70,
        picture: 'rs:pineapple_punch:9512',
        black: GLASS,
        ingredients: uses(['rs:pineapple', 2, 121], ['rs:orange', 1, 123], ['rs:lemon', 1, 122]),
        mixed: 'rs:mixed_punch',
        toFinish: `${POUR} garnish with lime chunks, pineapple chunks and a slice of orange before serving.`,
        garnishes: [LIME_CHUNKS, PINEAPPLE_CHUNKS, ORANGE_SLICE],
        drink: 'rs:pineapple_punch',
    },
    {
        button: 129,
        level: 32,
        experience: 160,
        picture: 'rs:drunk_dragon:9516',
        black: GLASS,
        ingredients: uses(['rs:vodka', 1, 130], ['rs:gin', 1, 131], ['rs:dwellberries', 1, 132]),
        mixed: 'rs:mixed_dragon',
        toFinish: `${POUR} garnish with pineapple chunks and cream, then heat it before serving.`,
        garnishes: [PINEAPPLE_CHUNKS, CREAM],
        heated: { poured: 'rs:mixed_dragon:9575', next: 'rs:mixed_dragon:9576', when: 'after' },
        drink: 'rs:drunk_dragon',
    },
    {
        button: 138,
        level: 33,
        experience: 170,
        picture: 'rs:choc_saturday:9518',
        black: GLASS,
        ingredients: uses(['rs:whisky', 1, 139], ['rs:equa_leaves', 1, 140], ['rs:bucket_of_milk', 1, 141], ['rs:chocolate_bar', 1, 142]),
        mixed: 'rs:mixed_saturday',
        toFinish: `${POUR} heat it, then garnish with cream and chocolate dust before serving.`,
        garnishes: [CHOCOLATE_DUST, CREAM],
        heated: { poured: 'rs:mixed_saturday:9572', next: 'rs:mixed_saturday:9573', when: 'before' },
        drink: 'rs:choc_saturday',
    },
    {
        button: 149,
        level: 37,
        experience: 180,
        picture: 'rs:blurberry_special:9520',
        black: GLASS,
        ingredients: uses(['rs:vodka', 1, 150], ['rs:brandy', 1, 151], ['rs:gin', 1, 152], ['rs:orange', 1, 153], ['rs:lemon', 2, 154]),
        mixed: 'rs:mixed_special',
        toFinish: `${POUR} garnish with orange chunks, lemon chunks, a sliced lime and Equa leaves before serving.`,
        garnishes: [ORANGE_CHUNKS, LEMON_CHUNKS, LIME_SLICE, EQUA_LEAVES],
        drink: 'rs:blurberry_special',
    },
];

export const MIXING_XP = 30;
