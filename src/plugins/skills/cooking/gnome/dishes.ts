import { type GnomeDish, SPICE, uses } from './gnome-screen';

/**
 * Gnome cooking as it is since 7 August 2006 ("Gnome Cuisine"): Gianne dough in a mould, baked; the half baked mould prepared on
 * its screen; baked again, which gives the mould back; and garnished, but for the two that are done by then. The levels and
 * ingredients are the cache's own screens (434, 435, 437); the XP and the garnishes tip.it's guide of late 2006
 * (captures/tipit_2006/gnome_cuisine.txt).
 */
export interface Dish extends GnomeDish {
    /** What preparing it makes, to be baked again (data/config/cooking.json). */
    halfMade: string;
    /** Out of the oven, and what goes over it; none for a dish that is done then. */
    baked?: string;
    garnish?: { item: string; amount: number }[];
    dish: string;
    /** The whole of its XP, from the raw mould on. */
    experience: number;
}

export interface Kind {
    screen: number;
    /** As the chatbox has it: "You bake the ..." and "You sprinkle the equa leaves over the ...". */
    called: string;
    mould: string;
    raw: string;
    halfBaked: string;
    /** What is said as the dough goes into the mould. */
    shaped: string;
    /** For preparing one. */
    experience: number;
    dishes: Dish[];
}

/** For half-baking a raw mould (cooking.json). */
export const HALF_BAKING_XP = 30;

const NO_BATTA = 'rs:unnamed_9526';
const NO_CRUNCHIES = 'rs:unnamed_9537';
const NO_BOWL = 'rs:unnamed_9546';
const EQUA_LEAVES = [{ item: 'rs:equa_leaves', amount: 1 }];
const MORE_SPICE = [{ item: SPICE, amount: 1 }];

const BATTAS: Dish[] = [
    {
        button: 91,
        level: 25,
        experience: 150,
        picture: 'rs:fruit_batta:9527',
        black: NO_BATTA,
        ingredients: uses(
            ['rs:pineapple_chunks', 1, 93],
            ['rs:orange_chunks', 1, 94],
            ['rs:lime_chunks', 1, 95],
            ['rs:equa_leaves', 4, 92],
        ),
        halfMade: 'rs:half_made_batta',
        baked: 'rs:unfinished_batta:9479',
        garnish: MORE_SPICE,
        dish: 'rs:fruit_batta',
    },
    {
        button: 102,
        level: 26,
        experience: 152,
        picture: 'rs:toad_batta:9529',
        black: NO_BATTA,
        ingredients: uses(['rs:equa_leaves', 1, 103], ['rs:toads_legs', 1, 104], [SPICE, 1, 105], ['rs:cheese', 1, 106]),
        halfMade: 'rs:half_made_batta:9482',
        dish: 'rs:toad_batta',
    },
    {
        button: 113,
        level: 27,
        experience: 154,
        picture: 'rs:worm_batta:9531',
        black: NO_BATTA,
        ingredients: uses([SPICE, 1, 114], ['rs:king_worm', 1, 115], ['rs:cheese', 1, 116]),
        halfMade: 'rs:half_made_batta:9480',
        baked: 'rs:unfinished_batta:9481',
        garnish: EQUA_LEAVES,
        dish: 'rs:worm_batta',
    },
    {
        button: 122,
        level: 28,
        experience: 156,
        picture: 'rs:vegetable_batta:9533',
        black: NO_BATTA,
        ingredients: uses(
            ['rs:tomato', 2, 123],
            ['rs:onion', 1, 124],
            ['rs:cabbage', 1, 125],
            ['rs:dwellberries', 1, 126],
            ['rs:cheese', 1, 127],
        ),
        halfMade: 'rs:half_made_batta:9485',
        baked: 'rs:unfinished_batta:9486',
        garnish: EQUA_LEAVES,
        dish: 'rs:vegetable_batta',
    },
    {
        button: 135,
        level: 29,
        experience: 158,
        picture: 'rs:cheese_plus_tom_batta:9535',
        black: NO_BATTA,
        ingredients: uses(['rs:tomato', 1, 136], ['rs:cheese', 1, 137]),
        halfMade: 'rs:half_made_batta:9483',
        baked: 'rs:unfinished_batta:9484',
        garnish: EQUA_LEAVES,
        dish: 'rs:cheese_plus_tom_batta',
    },
];

const BOWLS: Dish[] = [
    {
        button: 91,
        level: 30,
        experience: 170,
        picture: 'rs:worm_hole:9547',
        black: NO_BOWL,
        ingredients: uses(['rs:king_worm', 4, 92], ['rs:onion', 2, 93], [SPICE, 1, 94]),
        halfMade: 'rs:half_made_bowl:9559',
        baked: 'rs:unfinished_bowl:9560',
        garnish: EQUA_LEAVES,
        dish: 'rs:worm_hole',
    },
    {
        button: 100,
        level: 35,
        experience: 175,
        picture: 'rs:veg_ball:9549',
        black: NO_BOWL,
        ingredients: uses(['rs:onion', 2, 101], ['rs:potato', 2, 102], [SPICE, 1, 103]),
        halfMade: 'rs:half_made_bowl:9561',
        baked: 'rs:unfinished_bowl:9562',
        garnish: EQUA_LEAVES,
        dish: 'rs:veg_ball',
    },
    {
        button: 109,
        level: 40,
        experience: 185,
        picture: 'rs:tangled_toad_s_legs:9551',
        black: NO_BOWL,
        ingredients: uses(
            ['rs:toads_legs', 4, 110],
            ['rs:cheese', 2, 111],
            ['rs:equa_leaves', 2, 112],
            [SPICE, 1, 113],
            ['rs:dwellberries', 1, 114],
        ),
        halfMade: 'rs:half_made_bowl',
        dish: 'rs:tangled_toad_s_legs',
    },
    {
        button: 122,
        level: 42,
        experience: 190,
        picture: 'rs:chocolate_bomb:9553',
        black: NO_BOWL,
        ingredients: uses(['rs:chocolate_bar', 4, 123], ['rs:equa_leaves', 1, 124]),
        halfMade: 'rs:half_made_bowl:9563',
        baked: 'rs:unfinished_bowl:9564',
        garnish: [
            { item: 'rs:pot_of_cream', amount: 2 },
            { item: 'rs:chocolate_dust', amount: 1 },
        ],
        dish: 'rs:chocolate_bomb',
    },
];

const CRUNCHIES: Dish[] = [
    {
        button: 91,
        level: 10,
        experience: 100,
        picture: 'rs:toad_crunchies:9538',
        black: NO_CRUNCHIES,
        ingredients: uses(['rs:toads_legs', 2, 92], [SPICE, 1, 93]),
        halfMade: 'rs:half_made_crunchy:9581',
        baked: 'rs:unfinished_crunchy:9582',
        garnish: EQUA_LEAVES,
        dish: 'rs:toad_crunchies',
    },
    {
        button: 98,
        level: 12,
        experience: 102,
        picture: 'rs:spicy_crunchies:9540',
        black: NO_CRUNCHIES,
        ingredients: uses([SPICE, 1, 99], ['rs:equa_leaves', 2, 100]),
        halfMade: 'rs:half_made_crunchy:9579',
        baked: 'rs:unfinished_crunchy:9580',
        garnish: MORE_SPICE,
        dish: 'rs:spicy_crunchies',
    },
    {
        button: 105,
        level: 14,
        experience: 104,
        picture: 'rs:worm_crunchies:9542',
        black: NO_CRUNCHIES,
        ingredients: uses([SPICE, 1, 106], ['rs:king_worm', 2, 107], ['rs:equa_leaves', 1, 108]),
        halfMade: 'rs:half_made_crunchy:9583',
        baked: 'rs:unfinished_crunchy:9584',
        garnish: MORE_SPICE,
        dish: 'rs:worm_crunchies',
    },
    {
        button: 114,
        level: 16,
        experience: 106,
        picture: 'rs:chocchip_crunchies:9544',
        black: NO_CRUNCHIES,
        ingredients: uses(['rs:chocolate_bar', 2, 115], [SPICE, 1, 116]),
        halfMade: 'rs:half_made_crunchy',
        baked: 'rs:unfinished_crunchy:9578',
        garnish: [{ item: 'rs:chocolate_dust', amount: 1 }],
        dish: 'rs:chocchip_crunchies',
    },
];

/** Shaping the dough is on film for the bowl and the tray (11 August 2008, YouTube YOT-7UWy57M), and Lost City 377's for the tin. */
export const KINDS: Kind[] = [
    {
        screen: 434,
        called: 'gnome batta',
        mould: 'rs:batta_tin',
        raw: 'rs:raw_batta',
        halfBaked: 'rs:half_baked_batta',
        shaped: 'You put the Gianne dough into the batta tin.',
        experience: 40,
        dishes: BATTAS,
    },
    {
        screen: 435,
        called: 'gnome bowl',
        mould: 'rs:gnomebowl_mould',
        raw: 'rs:raw_gnomebowl',
        halfBaked: 'rs:half_baked_bowl',
        shaped: 'You use the mould to shape the dough into a rough bowl.',
        experience: 50,
        dishes: BOWLS,
    },
    {
        screen: 437,
        called: 'gnome crunchies',
        mould: 'rs:crunchy_tray',
        raw: 'rs:raw_crunchies',
        halfBaked: 'rs:half_baked_crunchy',
        shaped: 'You put the Gianne dough into the crunchy tray.',
        experience: 40,
        dishes: CRUNCHIES,
    },
];
