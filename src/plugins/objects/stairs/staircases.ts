/**
 * Where each staircase leads. A staircase's model spans several tiles and its far end is on another floor, so
 * unlike a ladder (straight up or down) every one has its own landing: `to` is a tile, `by` an offset from where the
 * player stands.
 *
 * Ported from 2004scape's `ladders+stairs/scripts/stairs.rs2` for the four ids below. Every entry was checked
 * against the 435 cache: the staircase with that id stands on that tile there (bridge tiles taken a level down, as
 * the client does). The entries whose tile holds a different id in this cache (Falador, Draynor and Rimmington,
 * rebuilt with 11734-11737 and others by 2006) were left out.
 */
export interface Staircase {
    id: number;
    at: [x: number, y: number, level: number];
    to?: [x: number, y: number, level: number];
    by?: { dx: number; dy: number; dlevel: number };
    where?: string;
}

export const STAIRCASE_IDS = [1722, 1723, 1725, 1726];

export const STAIRCASES: Staircase[] = [
    { id: 1722, at: [2662, 3321, 0], to: [2665, 3321, 1], where: 'Ardougne House - level 0' },
    { id: 1722, at: [3259, 3446, 0], to: [3259, 3449, 1], where: 'Varrock Museum - level 0' },
    { id: 1722, at: [3099, 3266, 0], to: [3102, 3266, 1], where: 'Draynor Morgans house - level 0' },
    { id: 1722, at: [3188, 3389, 0], to: [3188, 3392, 1], where: 'blackarm hideout - level 0' },
    { id: 1722, at: [2571, 3295, 0], to: [2571, 3294, 1], where: 'Ardougne Castle - level 0' },
    { id: 1722, at: [3212, 3473, 0], to: [3212, 3476, 1], where: 'Varrock Palace South - level 0' },
    { id: 1722, at: [3175, 3420, 0], to: [3175, 3419, 1], where: 'Varrock West Gate - level 0' },
    { id: 1722, at: [3239, 3489, 0], to: [3242, 3489, 1], where: 'Varrock Northern House - level 0' },
    { id: 1722, at: [2590, 3089, 0], to: [2590, 3092, 1], where: 'Yanille Wizard Tower - level 0' },
    { id: 1722, at: [2590, 3084, 1], to: [2590, 3087, 2], where: 'Yanille Wizard Tower - level 1' },
    { id: 1722, at: [2537, 3085, 0], by: { dx: 0, dy: -4, dlevel: 1 }, where: 'Yanille West Gate - level 0, South Staircase' },
    { id: 1722, at: [2537, 3096, 0], by: { dx: 0, dy: 4, dlevel: 1 }, where: 'Yanille West Gate - level 0, North Staircase' },
    { id: 1722, at: [2769, 3404, 0], to: [2769, 3407, 1], where: 'Keep Le Faye - level 0' },
    { id: 1722, at: [2769, 3398, 1], to: [2769, 3401, 2], where: 'Keep Le Faye - level 1' },
    { id: 1722, at: [2575, 3331, 0], by: { dx: 4, dy: 0, dlevel: 1 }, where: 'Ardy, Arlenas House - level 0' },
    { id: 1722, at: [2591, 3334, 0], to: [2594, 3334, 1], where: 'Ardy, Elenas House - level 0' },
    { id: 1722, at: [2568, 3268, 0], by: { dx: 0, dy: -4, dlevel: 1 }, where: 'Ardy, Carnillean house - level 0' },
    { id: 1722, at: [2669, 3243, 0], to: [2669, 3246, 1], where: 'Necromancer - level 0' },
    { id: 1722, at: [3156, 3435, 0], to: [3155, 3435, 1], where: 'Julia house' },
    { id: 1722, at: [3177, 3401, 0], to: [3176, 3401, 1], where: 'Varrock wall' },
    { id: 1722, at: [3188, 3355, 0], to: [3188, 3354, 1], where: 'champs guild https://youtu.be/es_xD6jgCbM?t=236' },
    { id: 1722, at: [2640, 4682, 1], to: [2640, 4685, 2], where: 'Grail castle - level 1' },
    { id: 1722, at: [2613, 3139, 0], to: [2612, 3139, 1] },
    { id: 1722, at: [2921, 4685, 0], to: [2921, 4684, 1], where: 'Yanille west gate - level 0' },
    { id: 1722, at: [2921, 4696, 0], to: [2921, 4699, 1], where: 'Yanille west gate - level 0' },
    { id: 1723, at: [2663, 3321, 1], to: [2661, 3321, 0], where: 'Ardougne House - level 1' },
    { id: 1723, at: [3259, 3447, 1], to: [3259, 3445, 0], where: 'Varrock Museum - level 1' },
    { id: 1723, at: [3100, 3266, 1], to: [3098, 3266, 0], where: 'Draynor Morgans house - level 1' },
    { id: 1723, at: [2631, 3322, 1], to: [2631, 3325, 0], where: "Lord Handelmort's mansion - level 1" },
    { id: 1723, at: [3188, 3390, 1], to: [3188, 3388, 0], where: 'blackarm hideout - level 0' },
    { id: 1723, at: [2571, 3295, 1], to: [2571, 3298, 0], where: 'Ardougne Castle - level 1' },
    { id: 1723, at: [3212, 3474, 1], to: [3212, 3472, 0], where: 'Varrock Palace South - level 1' },
    { id: 1723, at: [3175, 3420, 1], to: [3175, 3423, 0], where: 'Varrock West Gate - level 1' },
    { id: 1723, at: [3240, 3489, 1], to: [3238, 3489, 0], where: 'Varrock Northern House - level 1' },
    { id: 1723, at: [2590, 3090, 1], to: [2590, 3088, 0], where: 'Yanille Wizard Tower - level 1' },
    { id: 1723, at: [2590, 3085, 2], to: [2590, 3083, 1], where: 'Yanille Wizard Tower - level 2' },
    { id: 1723, at: [2537, 3085, 1], to: [2537, 3088, 0], where: 'Yanille West Gate - level 1, South Staircase' },
    { id: 1723, at: [2537, 3097, 1], to: [2537, 3095, 0], where: 'Yanille West Gate - level 1, North Staircase' },
    { id: 1723, at: [2769, 3405, 1], to: [2769, 3403, 0], where: 'Keep Le Faye - level 1' },
    { id: 1723, at: [2769, 3399, 2], to: [2769, 3397, 1], where: 'Keep Le Faye - level 2' },
    { id: 1723, at: [2576, 3331, 1], by: { dx: -4, dy: 0, dlevel: -1 }, where: 'Ardy, Arlenas House - level 1' },
    { id: 1723, at: [2592, 3334, 1], to: [2590, 3334, 0], where: 'Ardy, Elenas House - level 1' },
    { id: 1723, at: [2568, 3268, 1], by: { dx: 0, dy: 4, dlevel: -1 }, where: 'Ardy, Carnillean house - level 2' },
    { id: 1723, at: [2669, 3244, 1], to: [2669, 3242, 0], where: 'Necromancer - level 1' },
    { id: 1723, at: [3156, 3435, 1], to: [3159, 3435, 0], where: 'Julia house' },
    { id: 1723, at: [3177, 3401, 1], to: [3180, 3401, 0], where: 'Varrock wall' },
    { id: 1723, at: [3188, 3355, 1], to: [3188, 3358, 0], where: 'champs guild' },
    { id: 1723, at: [2640, 4683, 2], to: [2640, 4681, 1], where: 'Grail castle - level 2' },
    { id: 1723, at: [2613, 3139, 1], to: [2616, 3139, 0] },
    { id: 1723, at: [2921, 4685, 1], to: [2921, 4688, 0], where: 'Yanille west gate - level 1' },
    { id: 1723, at: [2921, 4697, 1], to: [2921, 4695, 0], where: 'Yanille west gate - level 1' },
    { id: 1725, at: [3227, 3393, 0], to: [3230, 3393, 1], where: 'Blue moon inn - level 0' },
    { id: 1725, at: [3285, 3493, 0], by: { dx: 0, dy: -4, dlevel: 1 }, where: 'Varrock - West of Lumbermill - level 0' },
    { id: 1725, at: [2732, 3377, 0], to: [2732, 3380, 1], where: 'Legends Guild - level 0' },
    { id: 1725, at: [2523, 3314, 0], to: [2523, 3313, 1], where: 'West Ardy House 01 - level 0' },
    { id: 1725, at: [2527, 3314, 1], to: [2527, 3313, 2], where: 'West Ardy House 01 - level 1' },
    { id: 1725, at: [3230, 3383, 0], to: [3230, 3382, 1], where: 'Varrock misc house' },
    { id: 1725, at: [2796, 3195, 0], to: [2796, 3198, 1], where: 'Brimhaven house' },
    { id: 1725, at: [2759, 3196, 0], to: [2759, 3195, 1], where: 'Brimhaven house' },
    { id: 1725, at: [2750, 3510, 0], to: [2750, 3513, 1], where: 'Camelot castle' },
    { id: 1726, at: [3228, 3393, 1], to: [3226, 3393, 0], where: 'Blue moon inn - level 1' },
    { id: 1726, at: [3285, 3493, 1], by: { dx: 0, dy: 4, dlevel: -1 }, where: 'Varrock - West of Lumbermill - level 1' },
    { id: 1726, at: [2732, 3378, 1], to: [2732, 3376, 0], where: 'Legends Guild - level 1' },
    { id: 1726, at: [2523, 3314, 1], to: [2523, 3317, 0], where: 'West Ardy House 01 - level 1' },
    { id: 1726, at: [2527, 3314, 2], to: [2527, 3317, 1], where: 'West Ardy House 01 - level 2' },
    { id: 1726, at: [3230, 3383, 1], to: [3230, 3386, 0], where: 'Varrock misc house' },
    { id: 1726, at: [2796, 3196, 1], to: [2796, 3194, 0], where: 'Brimhaven house' },
    { id: 1726, at: [2759, 3196, 1], to: [2759, 3199, 0], where: 'Brimhaven house' },
    { id: 1726, at: [2750, 3511, 1], to: [2750, 3509, 0], where: 'Camelot castle' },
];
