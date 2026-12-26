/**
 * Where each staircase leads. A staircase's model spans several tiles and its far end is on another floor, so
 * unlike a ladder (straight up or down) every one has its own landing: `to` is a tile, `by` an offset from where the
 * player stands. A staircase that goes both ways (1739, with Climb-up and Climb-down) has `to` for up and `down`
 * for down.
 *
 * Ported from 2004scape's `ladders+stairs/scripts/stairs.rs2` for the ids below. Every entry was checked against
 * the 435 cache: the staircase with that id stands on that tile there (bridge tiles taken a level down, as the
 * client does), and for 1738 to 1740 every landing is a tile the server lets a player stand on. The entries whose
 * tile holds a different id in this cache (Falador, Draynor, Rimmington, Port Sarim, the Wizards' Tower and others,
 * rebuilt with 11734-11737 and others by 2006) were left out.
 */
export interface Staircase {
    id: number;
    at: [x: number, y: number, level: number];
    to?: [x: number, y: number, level: number];
    down?: [x: number, y: number, level: number];
    by?: { dx: number; dy: number; dlevel: number };
    where?: string;
    /** What it says, for the few that say something. */
    line?: string;
    /** Ticks the player waits at it beyond the arrive delay, for one recorded so. */
    pause?: number;
}

export const STAIRCASE_IDS = [
    1722, 1723, 1725, 1726, 1736, 1737, 1742, 2522, 2523, 2539, 2540, 4568, 4569, 4570, 4620, 4622, 4625, 4626, 1743, 1744, 1738, 1739,
    1733, 1734, 1740, 2316, 2616, 2617, 7056, 7057, 9470, 9471, 9582, 9584, 11498, 11499, 11511, 12536, 12537, 12538, 11724, 11725, 11729,
    5094, 5096, 5097, 5098, 11731, 11732, 11733, 11734, 11735, 11736, 11737, 16173, 17143, 17155, 4493, 4494, 4495, 4496, 10525, 10526,
    11888, 11889, 11890, 14735, 14736, 14737, 1728, 1729, 5262, 5263, 5280, 5281, 5206, 5207, 10771, 10773, 10775, 10776, 15638,
];

/**
 * Staircases this cache has that 2004scape gives no landing for (the Fremennik Province,
 * Varrock palace's top floor, Morytania and a few more): rather than going nowhere, they go straight up or down a
 * level from where the player stands, as they did before they had landings.
 */
export const STRAIGHT_UP_OR_DOWN_IDS = [1738, 1739, 1740];

export const STAIRCASES: Staircase[] = [
    // The Mage Training Arena's two: the western one recorded (OSRS 1757 t16788 and t16845), the eastern the Shortest Path data's
    { id: 10775, at: [3357, 3306, 0], to: [3357, 3307, 1], where: 'the Mage Training Arena, west - level 0' },
    { id: 10776, at: [3357, 3306, 1], to: [3360, 3306, 0], where: 'the Mage Training Arena, west - level 1' },
    { id: 10771, at: [3367, 3306, 0], to: [3369, 3307, 1], where: 'the Mage Training Arena, east - level 0' },
    { id: 10773, at: [3367, 3306, 1], to: [3366, 3306, 0], where: 'the Mage Training Arena, east - level 1' },
    // The Ectofuntus: up to its bone grinder, and round and down to the pool of ectoplasm. Recorded (OSRS 1846 t6117 and t6171,
    // 377 t21, t57, t992 and t1009), but for the topmost flight, which is the Shortest Path data's, as are all of these
    // OSRS recording 369 (t3400 up the eastern one, t3594 down the western)
    { id: 5206, at: [3537, 3551, 0], to: [3537, 3554, 1], where: "Fenkenstrain's castle, west" },
    { id: 5206, at: [3559, 3551, 0], to: [3559, 3554, 1], where: "Fenkenstrain's castle, east" },
    { id: 5207, at: [3537, 3552, 1], to: [3537, 3549, 0], where: "Fenkenstrain's castle, west" },
    { id: 5207, at: [3559, 3552, 1], to: [3559, 3549, 0], where: "Fenkenstrain's castle, east" },
    { id: 5280, at: [3666, 3518, 0], by: { dx: 0, dy: 5, dlevel: 1 }, where: 'the Ectofuntus - level 0' },
    { id: 5281, at: [3666, 3520, 1], by: { dx: 0, dy: -5, dlevel: -1 }, where: 'the Ectofuntus - level 1' },
    { id: 5263, at: [3689, 9887, 3], to: [3688, 9888, 2], where: 'the pool of slime - level 3' },
    { id: 5262, at: [3689, 9887, 2], to: [3692, 9887, 3], where: 'the pool of slime - level 2' },
    { id: 5263, at: [3672, 9887, 2], to: [3675, 9888, 1], where: 'the pool of slime - level 2' },
    { id: 5262, at: [3672, 9887, 1], to: [3671, 9886, 2], where: 'the pool of slime - level 1' },
    { id: 5263, at: [3684, 9887, 1], to: [3683, 9888, 0], where: 'the pool of slime - level 1' },
    { id: 5262, at: [3684, 9887, 0], to: [3687, 9887, 1], where: 'the pool of slime - level 0' },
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
    { id: 1738, at: [3204, 3207, 0], to: [3205, 3209, 1], where: 'Lumbridge Castle South - level 0' },
    { id: 1738, at: [3204, 3229, 0], to: [3205, 3228, 1], where: 'Lumbridge Castle North - level 0' },
    { id: 1738, at: [2572, 3240, 0], to: [2571, 3241, 1], where: 'Clock Tower - level 0' },
    { id: 1738, at: [2648, 3310, 0], to: [2649, 3312, 1], where: 'Ardougne House - level 0' },
    { id: 1738, at: [2673, 3300, 0], to: [2675, 3300, 1], where: 'Ardougne House - level 0' },
    { id: 1738, at: [2746, 3460, 0], to: [2745, 3461, 1], where: 'Party Room East - level 0' },
    { id: 1738, at: [2728, 3460, 0], to: [2729, 3462, 1], where: 'Party Room West - level 0' },
    { id: 1738, at: [2698, 3496, 0], to: [2698, 3495, 1], where: 'Seers Village Pub - level 0' },
    { id: 1738, at: [3255, 3421, 0], to: [3255, 3420, 1], where: 'Varrock East Bank - level 0' },
    { id: 1738, at: [3237, 3447, 0], to: [3239, 3447, 1], where: 'Varrock House - level 0' },
    { id: 1738, at: [2898, 3428, 0], to: [2898, 3427, 1], where: 'Taverley Sanfew House - level 0' },
    { id: 1738, at: [3202, 3497, 0], to: [3203, 3496, 1], where: 'Varrock Palace Northwest Tower - level 0' },
    { id: 1738, at: [3218, 3496, 0], to: [3220, 3496, 1], where: 'Varrock Palace North East - level 0' },
    { id: 1738, at: [2572, 3325, 0], to: [2574, 3325, 1], where: 'Ardy, The Flying Horse - level 0' },
    { id: 1738, at: [2566, 3322, 0], to: [2566, 3321, 1], where: 'Ardy, house connected to Flying Horse - level 0' },
    { id: 1738, at: [2531, 3294, 0], to: [2531, 3293, 1], where: 'West Ardy Church - level 0' },
    { id: 1738, at: [2542, 3324, 0], to: [2543, 3326, 1], where: 'West Ardy house 02 - level 0' },
    { id: 1738, at: [2616, 3208, 0], to: [2618, 3208, 1], where: 'Monastery East - level 0' },
    { id: 1738, at: [2595, 3208, 0], to: [2597, 3208, 1], where: 'Monastery West - level 0' },
    { id: 1738, at: [2895, 3513, 0], to: [2897, 3513, 1], where: "Heroes' Guild - level 0" },
    { id: 1738, at: [3144, 3447, 0], to: [3143, 3448, 1], where: 'Cooking Guild' },
    { id: 1738, at: [3258, 3487, 0], to: [3258, 3486, 1], where: 'Varrock church' },
    { id: 1738, at: [3312, 3185, 0], to: [3314, 3185, 1], where: 'Al Kharid General Store' },
    { id: 1738, at: [2517, 3429, 0], to: [2518, 3431, 1], where: 'Hadley house - ground floor' },
    { id: 1738, at: [3082, 3124, 0], to: [3084, 3124, 1], where: 'Tutorial island Quest Guide house - ground floor' },
    { id: 1738, at: [2761, 4680, 0], to: [2762, 4682, 1], where: 'Grail castle (quest) - ground floor' },
    { id: 1738, at: [2776, 4683, 0], to: [2777, 4685, 1], where: 'Grail castle (quest) - ground floor' },
    { id: 1738, at: [2633, 4680, 0], to: [2634, 4682, 1], where: 'Grail castle - ground floor' },
    { id: 1738, at: [2648, 4683, 0], to: [2649, 4685, 1], where: 'Grail castle- ground floor' },
    { id: 1738, at: [3115, 3107, 0], to: [3117, 3107, 1], where: 'Tutorial Church - ground floor' },
    { id: 1738, at: [3221, 3472, 2], to: [3223, 3472, 3], where: 'Varrock castle east tower - level 2' },
    // The Warriors' Guild's three flights, recorded (OSRS 1698 t3646, 2262 t882 and t996, 3276 t1994 to t3312)
    { id: 1738, at: [2839, 3537, 0], to: [2840, 3539, 1], where: "Warriors' Guild - level 0" },
    { id: 1739, at: [2839, 3537, 1], to: [2840, 3539, 2], down: [2841, 3538, 0], where: "Warriors' Guild - level 1" },
    { id: 15638, at: [2840, 3538, 2], to: [2841, 3538, 1], where: "Warriors' Guild - level 2" },
    { id: 1739, at: [3204, 3207, 1], to: [3205, 3209, 2], down: [3205, 3209, 0], where: 'Lumbridge Castle South - level 1' },
    { id: 1739, at: [3204, 3229, 1], to: [3206, 3229, 2], down: [3205, 3228, 0], where: 'Lumbridge Castle North - level 1' },
    { id: 1739, at: [2572, 3240, 1], to: [2571, 3241, 2], down: [2572, 3242, 0], where: 'Clock Tower - level 1' },
    { id: 1739, at: [3202, 3497, 1], to: [3204, 3497, 2], down: [3203, 3496, 0], where: 'Varrock Palace Northwest Tower - level 1' },
    { id: 1739, at: [3258, 3487, 1], to: [3258, 3486, 2], down: [3258, 3486, 0], where: 'Varrock church' },
    { id: 1739, at: [3258, 3487, 2], to: [3258, 3486, 3], down: [3258, 3486, 1], where: 'Varrock church' },
    { id: 1740, at: [3205, 3208, 2], to: [3205, 3209, 1], where: 'Lumbridge Castle South - level 2' },
    { id: 1740, at: [3205, 3229, 2], to: [3205, 3228, 1], where: 'Lumbridge Castle North - level 2' },
    { id: 1740, at: [2572, 3241, 2], to: [2572, 3242, 1], where: 'Clock Tower - level 2' },
    { id: 1740, at: [2649, 3311, 1], to: [2650, 3311, 0], where: 'Ardougne House - level 1' },
    { id: 1740, at: [2674, 3300, 1], to: [2674, 3299, 0], where: 'Ardougne House - level 1' },
    { id: 1740, at: [2746, 3461, 1], to: [2746, 3462, 0], where: 'Party Room East - level 1' },
    { id: 1740, at: [2729, 3461, 1], to: [2730, 3461, 0], where: 'Party Room West - level 1' },
    { id: 1740, at: [2698, 3496, 1], to: [2697, 3496, 0], where: 'Seers Village Pub - level 1' },
    { id: 1740, at: [3255, 3421, 1], to: [3254, 3421, 0], where: 'Varrock East Bank - level 0' },
    { id: 1740, at: [2898, 3428, 1], to: [2897, 3428, 0], where: 'Taverley Sanfew House - level 1' },
    { id: 1740, at: [3203, 3497, 2], to: [3203, 3496, 1], where: 'Varrock Palace Northwest Tower - level 2' },
    { id: 1740, at: [3219, 3496, 1], to: [3220, 3496, 0], where: 'Varrock Palace North East - level 1' },
    { id: 1740, at: [2573, 3325, 1], to: [2573, 3324, 0], where: 'Ardy, The Flying Horse - level 1' },
    { id: 1740, at: [2566, 3322, 1], to: [2565, 3322, 0], where: 'Ardy, house connected to Flying Horse - level 1' },
    { id: 1740, at: [2531, 3294, 1], to: [2530, 3294, 0], where: 'West Ardy Church - level 1' },
    { id: 1740, at: [2543, 3325, 1], to: [2544, 3325, 0], where: 'West Ardy house 02 - level 1' },
    { id: 1740, at: [2617, 3208, 1], to: [2617, 3207, 0], where: 'Monastery East - level 1' },
    { id: 1740, at: [2596, 3208, 1], to: [2596, 3207, 0], where: 'Monastery West - level 1' },
    { id: 1740, at: [2896, 3513, 1], to: [2896, 3512, 0], where: "Heroes' Guild - level 1" },
    { id: 1740, at: [3144, 3448, 1], to: [3143, 3448, 0], where: 'Cooking guild' },
    { id: 1740, at: [3238, 3447, 1], to: [3239, 3447, 0], where: 'Varrock house' },
    { id: 1740, at: [3258, 3487, 3], to: [3258, 3486, 2], where: 'Varrock church' },
    { id: 1740, at: [3313, 3185, 1], to: [3313, 3184, 0], where: 'Al Kharid General Store' },
    { id: 1740, at: [2518, 3430, 1], to: [2519, 3430, 0], where: 'Hadley house - level 1' },
    { id: 1740, at: [2762, 4681, 1], to: [2763, 4681, 0], where: 'Grail castle (quest) - level 1' },
    { id: 1740, at: [2777, 4684, 1], to: [2778, 4684, 0], where: 'Grail castle (quest) - level 1' },
    { id: 1740, at: [2634, 4681, 1], to: [2635, 4681, 0], where: 'Grail castle (quest) - level 1' },
    { id: 1740, at: [2649, 4684, 1], to: [2650, 4684, 0], where: 'Grail castle - level 1' },
    { id: 1740, at: [3083, 3124, 1], to: [3084, 3124, 0], where: 'Tutorial island Quest Guide house - 1st floor' },
    { id: 1740, at: [3116, 3107, 1], to: [3117, 3107, 0], where: 'Tutorial Church - upper floor' },
    { id: 1740, at: [3222, 3472, 3], to: [3222, 3471, 2], where: 'Varrock castle east tower - level 3' },
    // Draynor Manor's, from the 2006 rework (2004Scape's manor has others): the landings, as an OSRS recording climbs
    // all four (rune-js-research, MOVEMENT.md "Draynor Manor stairs and doors")
    { id: 11498, at: [3108, 3362, 0], to: [3109, 3366, 1], where: 'Draynor Manor - hall' },
    { id: 11499, at: [3108, 3364, 1], to: [3108, 3361, 0], where: 'Draynor Manor - level 1' },
    { id: 11511, at: [3104, 3362, 1], to: [3105, 3364, 2], where: 'Draynor Manor - level 1, spiral' },
    { id: 9584, at: [3105, 3363, 2], to: [3106, 3363, 1], where: 'Draynor Manor - level 2, spiral' },
    // Five more the 435 map has, landed where Lost City 377's stairs.rs2 lands them (2004scape's has none of them)
    { id: 1722, at: [2914, 3539, 0], to: [2914, 3542, 1], where: 'Burthorpe pub - level 0' },
    { id: 1723, at: [2914, 3540, 1], to: [2914, 3538, 0], where: 'Burthorpe pub - level 1' },
    { id: 9584, at: [2932, 3282, 1], to: [2932, 3281, 0], where: 'Crafting Guild - level 1' },
    { id: 9584, at: [3024, 3261, 1], to: [3025, 3261, 0], where: 'Port Sarim - level 1' },
    { id: 9584, at: [3026, 3248, 1], to: [3025, 3248, 0], where: 'Port Sarim - level 1' },
    // The manor's stairs to the vampire's crypt and back (2004Scape's cryptstairsdown and cryptstairsup), walked rather
    // than climbed. What they say is on a video uploaded 21 October 2006 (LfUTWKG5Ey4, 2:22 and 2:43)
    { id: 2616, at: [3115, 3357, 0], to: [3077, 9771, 0], where: 'Draynor Manor - to the basement', line: 'You walk down the stairs...' },
    { id: 2617, at: [3077, 9768, 0], to: [3115, 3356, 0], where: 'Draynor Manor - basement, up', line: 'You walk up the stairs...' },
    // Up out of the dungeons (Lost City 377's stairs.rs2)
    { id: 1734, at: [2569, 9522, 0], to: [2569, 3121, 0], where: 'Yanille dungeon, outside of town' },
    { id: 1734, at: [2603, 9478, 0], to: [2606, 3078, 0], where: 'Yanille town dungeon' },
    { id: 1734, at: [2724, 9774, 0], to: [2723, 3374, 0], where: "Legends' Guild dungeon" },
    // Kept on the row they came by, as recorded (cap102 t120 to t136)
    { id: 1734, at: [3187, 9833, 0], by: { dx: -4, dy: -6400, dlevel: 0 }, where: 'Varrock West Bank basement' },
    { id: 1734, at: [3044, 10324, 0], to: [3045, 3927, 0], where: 'Wilderness dungeon' },
    // Out of the pit under Yanille's dungeon, where a slip on the ledge or the monkey bars lands
    { id: 2316, at: [2578, 9584, 0], to: [2567, 9524, 0], where: 'Yanille dungeon pit', line: 'You go up the stairs...' },
    // Brimhaven Dungeon's two (Lost City 289's karam_dungeon.rs2, and OSRS's landings in the Shortest Path data); both of
    // the second pair's are recorded (OSRS 90, 1104)
    { id: 5094, at: [2648, 9592, 0], to: [2643, 9595, 2], where: 'Brimhaven Dungeon - north, up' },
    { id: 5096, at: [2644, 9593, 2], to: [2649, 9591, 0], where: 'Brimhaven Dungeon - north, down' },
    { id: 5097, at: [2635, 9514, 0], to: [2636, 9510, 2], where: 'Brimhaven Dungeon - south, up' },
    { id: 5098, at: [2635, 9511, 2], to: [2636, 9517, 0], where: 'Brimhaven Dungeon - south, down' },
    // Falador's, from the 2006 rework, which no recording climbs: OSRS's landings (the Shortest Path data, by Jagex's names;
    // the recorded climbs of Falador's ladders are where it has them). A broad staircase keeps the player on their side.
    { id: 11724, at: [2968, 3347, 0], to: [2968, 3348, 1], where: 'Falador, the wall by the castle' },
    { id: 11725, at: [2968, 3347, 1], to: [2971, 3347, 0], where: 'Falador, the wall by the castle' },
    { id: 11729, at: [2954, 3338, 0], to: [2956, 3338, 1], where: "White Knights' Castle, spiral" },
    { id: 11731, at: [2955, 3338, 1], to: [2955, 3337, 0], where: "White Knights' Castle, spiral" },
    { id: 11729, at: [2960, 3338, 1], to: [2959, 3339, 2], where: "White Knights' Castle, spiral" },
    { id: 11731, at: [2960, 3339, 2], to: [2960, 3340, 1], where: "White Knights' Castle, spiral" },
    { id: 11729, at: [2957, 3338, 2], to: [2959, 3338, 3], where: "White Knights' Castle, spiral" },
    { id: 11731, at: [2958, 3338, 3], to: [2958, 3337, 2], where: "White Knights' Castle, spiral" },
    { id: 11729, at: [3011, 3338, 0], to: [3011, 3337, 1], where: 'Falador, spiral' },
    { id: 11731, at: [3011, 3338, 1], to: [3010, 3338, 0], where: 'Falador, spiral' },
    { id: 11732, at: [2973, 3384, 0], to: [2972, 3385, 1], where: 'Falador house, spiral' },
    { id: 11733, at: [2973, 3385, 1], to: [2973, 3386, 0], where: 'Falador house, spiral' },
    { id: 11732, at: [3034, 3363, 0], to: [3035, 3364, 1], where: 'Falador house, spiral' },
    { id: 11733, at: [3035, 3363, 1], to: [3036, 3363, 0], where: 'Falador house, spiral' },
    { id: 11732, at: [3048, 3352, 0], to: [3049, 3354, 1], where: 'Falador house, spiral' },
    { id: 11733, at: [3049, 3353, 1], to: [3050, 3353, 0], where: 'Falador house, spiral' },
    { id: 11734, at: [2984, 3337, 1], by: { dx: 0, dy: 4, dlevel: 1 }, where: 'Falador' },
    { id: 11735, at: [2984, 3338, 2], by: { dx: 0, dy: -4, dlevel: -1 }, where: 'Falador' },
    { id: 11734, at: [3018, 3343, 0], by: { dx: 4, dy: 0, dlevel: 1 }, where: 'Falador' },
    { id: 11735, at: [3019, 3343, 1], by: { dx: -4, dy: 0, dlevel: -1 }, where: 'Falador' },
    { id: 11734, at: [3021, 3332, 0], by: { dx: 4, dy: 0, dlevel: 1 }, where: 'Falador' },
    { id: 11735, at: [3022, 3332, 1], by: { dx: -4, dy: 0, dlevel: -1 }, where: 'Falador' },
    // UNVERIFIED (CW-25): the next two's landings, four tiles on as the others of their kind; OSRS's routes leave these out.
    // A recording of one climb would settle it
    { id: 11734, at: [3044, 3381, 0], by: { dx: 0, dy: 4, dlevel: 1 }, where: 'Falador' },
    { id: 11735, at: [3044, 3382, 1], by: { dx: 0, dy: -4, dlevel: -1 }, where: 'Falador' },
    { id: 11736, at: [2959, 3369, 0], by: { dx: 0, dy: 4, dlevel: 1 }, where: 'Falador house' },
    { id: 11737, at: [2959, 3370, 1], by: { dx: 0, dy: -4, dlevel: -1 }, where: 'Falador house' },
    { id: 11736, at: [2971, 3370, 0], by: { dx: 0, dy: 4, dlevel: 1 }, where: 'Falador house' },
    { id: 11737, at: [2971, 3371, 1], by: { dx: 0, dy: -4, dlevel: -1 }, where: 'Falador house' },
    { id: 11736, at: [3045, 3363, 0], by: { dx: 0, dy: 4, dlevel: 1 }, where: 'Falador house' },
    { id: 11737, at: [3045, 3364, 1], by: { dx: 0, dy: -4, dlevel: -1 }, where: 'Falador house' },
    // Port Sarim's and the Crafting Guild's spirals up, whose ways down (9584) are above, and Rimmington's: OSRS's landings
    // (the Shortest Path data)
    { id: 9582, at: [3023, 3261, 0], to: [3025, 3261, 1], where: 'Port Sarim' },
    { id: 9582, at: [3026, 3248, 0], to: [3026, 3247, 1], where: 'Port Sarim' },
    // UNVERIFIED (CW-26): beside the top, as Port Sarim's of the same turn; OSRS's routes leave the guild's out. A recording
    // of one climb would settle it
    { id: 9582, at: [2931, 3282, 0], to: [2933, 3282, 1], where: 'Crafting Guild' },
    { id: 9470, at: [2965, 3215, 0], to: [2968, 3215, 1], where: 'Rimmington' },
    { id: 9471, at: [2966, 3215, 1], to: [2964, 3215, 0], where: 'Rimmington' },
    // Down into the cellars and dungeons whose ways up (1734) are above: OSRS's landings (the Shortest Path data), and Lost City
    // 377's for the town dungeon of Yanille (stairs.rs2). Varrock's is OSRS's as recorded (cap102)
    // UNVERIFIED (CW-29): Varrock's holds the player a tick more than others do, as recorded, but only the once. A second
    // recording of it would settle it
    { id: 1733, at: [3187, 3433, 0], by: { dx: 4, dy: 6400, dlevel: 0 }, pause: 1, where: 'Varrock West Bank' },
    { id: 1733, at: [2724, 3374, 0], to: [2727, 9774, 0], where: "Legends' Guild" },
    { id: 1733, at: [2603, 3078, 0], to: [2601, 9478, 0], where: 'Yanille, to the town dungeon' },
    { id: 1733, at: [2569, 3122, 0], to: [2569, 9525, 0], where: 'Yanille, outside of town' },
    { id: 1733, at: [3044, 3924, 0], to: [3044, 10322, 0], where: 'Wilderness' },
    { id: 1733, at: [3058, 3376, 0], by: { dx: -3, dy: 6400, dlevel: 0 }, where: 'Falador, to the Dwarven Mine' },
    { id: 16173, at: [3059, 9776, 0], by: { dx: 3, dy: -6400, dlevel: 0 }, where: 'Dwarven Mine' },
    // The Wizards' Tower's, a tick after the player gets there, as recorded (cap1693 t4270 and t4405)
    { id: 12536, at: [3103, 3159, 0], to: [3104, 3161, 1], where: "Wizards' Tower - level 0" },
    { id: 12537, at: [3103, 3159, 1], to: [3104, 3161, 2], down: [3104, 3161, 0], where: "Wizards' Tower - level 1" },
    { id: 12538, at: [3104, 3160, 2], to: [3104, 3161, 1], where: "Wizards' Tower - level 2" },
    // OSRS's landings (the Shortest Path data)
    { id: 7057, at: [3090, 3251, 0], to: [3093, 3251, 1], where: 'Draynor Village' },
    { id: 7056, at: [3091, 3251, 1], to: [3089, 3251, 0], where: 'Draynor Village' },
    // Map squares 33_76 and 38_71 copy Draynor Village and the lighthouse: their landings are those, shifted across
    { id: 7057, at: [2130, 4915, 0], to: [2133, 4915, 1], where: 'the copy of Draynor Village' },
    { id: 7056, at: [2131, 4915, 1], to: [2129, 4915, 0], where: 'the copy of Draynor Village' },
    { id: 4568, at: [2442, 4600, 0], to: [2441, 4601, 1], where: 'the copy of the lighthouse - level 0' },
    { id: 4569, at: [2442, 4600, 1], to: [2441, 4601, 2], down: [2442, 4602, 0], where: 'the copy of the lighthouse - level 1' },
    { id: 4570, at: [2442, 4601, 2], to: [2442, 4602, 1], where: 'the copy of the lighthouse - level 2' },
    // Two houses in map square 44_79: no source names them; their stairs face as the Varrock Museum's and land as those do
    { id: 1722, at: [2841, 5093, 0], to: [2841, 5096, 1], where: 'square 44_79, west - level 0' },
    { id: 1723, at: [2841, 5094, 1], to: [2841, 5092, 0], where: 'square 44_79, west - level 1' },
    { id: 1722, at: [2853, 5093, 0], to: [2853, 5096, 1], where: 'square 44_79, east - level 0' },
    { id: 1723, at: [2853, 5094, 1], to: [2853, 5092, 0], where: 'square 44_79, east - level 1' },
    // The Black Knights' Fortress's, up and down as recorded (OSRS 469 t4352 and t4514)
    { id: 17143, at: [3010, 3515, 0], to: [3010, 3514, 1], where: "Black Knights' Fortress - level 0" },
    { id: 17155, at: [3011, 3515, 1], to: [3012, 3515, 0], where: "Black Knights' Fortress - level 1" },
    // UNVERIFIED (CW-31): the fortress's other spirals, set down south of the stair as the recorded one up does, or as far off by its
    // turn; neither OSRS's routes nor a recording has them. A recording of one climb would settle it
    { id: 17143, at: [3010, 3516, 2], to: [3010, 3515, 3], where: "Black Knights' Fortress - level 2, west" },
    { id: 17155, at: [3010, 3516, 3], to: [3010, 3515, 2], where: "Black Knights' Fortress - level 3, west" },
    { id: 17143, at: [3029, 3506, 2], to: [3028, 3507, 3], where: "Black Knights' Fortress - level 2, east" },
    { id: 17155, at: [3029, 3507, 3], to: [3028, 3507, 2], where: "Black Knights' Fortress - level 3, east" },
    // The lighthouse's north of the Barbarian Outpost, a tick after the player gets there, as recorded (cap90 t4603); OSRS's
    // landings (the Shortest Path data)
    { id: 4568, at: [2506, 3640, 0], to: [2505, 3641, 1], where: 'the lighthouse - level 0' },
    { id: 4569, at: [2506, 3640, 1], to: [2505, 3641, 2], down: [2506, 3642, 0], where: 'the lighthouse - level 1' },
    { id: 4570, at: [2506, 3641, 2], to: [2506, 3642, 1], where: 'the lighthouse - level 2' },
    // Burthorpe Castle's, up, and the games room's under it (Lost City 377, stairs.rs2; OSRS lands there too, cap3252 t4164 to
    // t5016). The two between the castle and the games room land here or there (burthorpe.plugin.ts)
    { id: 4626, at: [2897, 3566, 0], to: [2897, 3569, 1], where: 'Burthorpe Castle' },
    // As recorded both ways (OSRS cap1788 t6633 and t6659)
    { id: 10525, at: [3446, 2911, 0], to: [3449, 2911, 1], where: "Nardah, the mayor's house" },
    { id: 10526, at: [3447, 2911, 1], to: [3445, 2911, 0], where: "Nardah, the mayor's house" },
    { id: 4625, at: [2897, 3567, 1], to: [2897, 3565, 0], where: 'Burthorpe Castle' },
    { id: 4620, at: [2207, 4935, 1], to: [2207, 4938, 0], where: 'Burthorpe games room' },
    { id: 4622, at: [2207, 4935, 0], to: [2207, 4934, 1], where: 'Burthorpe games room' },
    { id: 4620, at: [2212, 4942, 1], to: [2212, 4940, 0], where: 'Burthorpe games room' },
    { id: 4622, at: [2212, 4941, 0], to: [2212, 4944, 1], where: 'Burthorpe games room' },
    // West Ardougne's plague house and the Rehnisons' (Lost City 377, plaguehouse.rs2 and rehnisons.rs2; OSRS lands there too)
    { id: 2522, at: [2536, 3268, 0], to: [2537, 9670, 0], where: 'West Ardougne plague house', line: 'You walk down the stairs...' },
    { id: 2523, at: [2536, 9671, 0], to: [2536, 3271, 0], where: 'West Ardougne plague house', line: 'You walk up the stairs...' },
    { id: 2539, at: [2527, 3332, 0], to: [2527, 3331, 1], where: 'the Rehnisons', line: 'You walk up the stairs.' },
    { id: 2540, at: [2527, 3332, 1], to: [2527, 3331, 0], where: 'the Rehnisons', line: 'You walk down the stairs.' },
    // Ardougne's, east and west (Lost City 377, stairs.rs2)
    { id: 1736, at: [2662, 3291, 1], to: [2662, 3294, 0], where: 'Ardougne house' },
    { id: 1736, at: [2647, 3302, 1], to: [2645, 3302, 0], where: 'Ardougne house' },
    { id: 1736, at: [2648, 3295, 1], to: [2648, 3293, 0], where: 'Ardougne house' },
    { id: 1736, at: [2530, 3317, 1], to: [2530, 3320, 0], where: 'West Ardougne house' },
    { id: 1736, at: [2526, 3292, 1], to: [2526, 3290, 0], where: 'West Ardougne church' },
    { id: 1736, at: [2516, 3425, 1], to: [2516, 3423, 0], where: 'Baxtorian Falls, the guide' },
    { id: 1737, at: [2662, 3291, 0], to: [2661, 3291, 1], where: 'Ardougne house' },
    { id: 1737, at: [2646, 3302, 0], to: [2648, 3301, 1], where: 'Ardougne house' },
    { id: 1737, at: [2648, 3294, 0], to: [2649, 3296, 1], where: 'Ardougne house' },
    { id: 1737, at: [2530, 3317, 0], to: [2529, 3317, 1], where: 'West Ardougne house' },
    { id: 1737, at: [2526, 3291, 0], to: [2527, 3293, 1], where: 'West Ardougne church' },
    { id: 1737, at: [2516, 3424, 0], to: [2517, 3426, 1], where: 'Baxtorian Falls, the guide' },
    // The Slayer Tower's, as OSRS records them climbed (4493: cap4056 t2611; 4494: cap100; 4495: cap1142 t776; 4496: cap91
    // t15918, and more of each: research/WAYS-2006.md). Lost City 377 has no landing for them
    { id: 4493, at: [3434, 3537, 0], to: [3433, 3537, 1], where: 'Slayer Tower - ground floor' },
    { id: 4494, at: [3434, 3537, 1], to: [3438, 3537, 0], where: 'Slayer Tower - first floor, down' },
    { id: 4495, at: [3413, 3540, 1], to: [3417, 3540, 2], where: 'Slayer Tower - first floor, up' },
    { id: 4496, at: [3415, 3540, 2], to: [3412, 3540, 1], where: 'Slayer Tower - top floor' },
    // The Dark Wizards' Tower and the Rogues' Castle: up in the one, and up to and down from the first floor of the other, as OSRS
    // records them (cap469; cap462, cap463 and cap464; research/WAYS-2006.md).
    // UNVERIFIED (MR-38): the rest by the rule that spirals of this kind land by their turn alone, as three others recorded in
    // full do. A recording of one climbed down would settle it.
    { id: 11888, at: [2907, 3334, 0], to: [2908, 3336, 1], where: "Dark Wizards' Tower - ground floor" },
    { id: 11889, at: [2907, 3334, 1], to: [2908, 3336, 2], down: [2909, 3335, 0], where: "Dark Wizards' Tower - first floor" },
    { id: 11890, at: [2908, 3335, 2], to: [2909, 3335, 1], where: "Dark Wizards' Tower - top floor" },
    { id: 14735, at: [3280, 3936, 0], to: [3282, 3936, 1], where: "Rogues' Castle - ground floor" },
    { id: 14736, at: [3280, 3936, 1], to: [3282, 3936, 2], down: [3281, 3935, 0], where: "Rogues' Castle - first floor" },
    { id: 14736, at: [3280, 3936, 2], to: [3282, 3936, 3], down: [3281, 3935, 1], where: "Rogues' Castle - second floor" },
    { id: 14737, at: [3281, 3936, 3], to: [3281, 3935, 2], where: "Rogues' Castle - top floor" },
    // Within Yanille's Agility Dungeon, to its deeper part and back (Lost City 377, stairs.rs2)
    { id: 1728, at: [2620, 9497, 0], to: [2620, 9566, 0], where: 'Yanille dungeon - part a' },
    { id: 1729, at: [2620, 9562, 0], to: [2621, 9496, 0], where: 'Yanille dungeon - part b' },
];

type ByTurn = readonly (readonly [dx: number, dy: number])[];
/**
 * The Tree Gnome Stronghold's spirals, and Miscellania's: landing by the way each is turned (west, north, east, south), from its
 * own tile (Lost City 377, stairs.rs2, loc_1742 and loc_1744).
 */
// UNVERIFIED (CW-36): Miscellania's middle floors (1743), which Lost City leaves out, land as the ones above and below them do.
// A recording of one climb would settle it.
const UP_BY_TURN: ByTurn = [
    [2, 0],
    [0, -1],
    [-1, 1],
    [1, 2],
];
const DOWN_BY_TURN: ByTurn = [
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 0],
];
/** The top stands a tile off the foot, by the turn too. */
const TOP_FROM_FOOT: ByTurn = [
    [1, 0],
    [0, 0],
    [0, 1],
    [1, 1],
];

export const spiralLanding = (
    { objectId, x, y, level, orientation }: { objectId: number; x: number; y: number; level: number; orientation: number },
    way: 'up' | 'down',
): [x: number, y: number, level: number] | null => {
    const turn = orientation & 3;
    if (way === 'up' && (objectId === 1742 || objectId === 1743)) {
        return [x + UP_BY_TURN[turn][0], y + UP_BY_TURN[turn][1], level + 1];
    }
    if (way === 'down' && (objectId === 1744 || objectId === 1743)) {
        const [fromX, fromY] = objectId === 1743 ? TOP_FROM_FOOT[turn] : [0, 0];
        return [x + fromX + DOWN_BY_TURN[turn][0], y + fromY + DOWN_BY_TURN[turn][1], level - 1];
    }
    return null;
};
