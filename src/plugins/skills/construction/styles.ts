/**
 * What a style of house has in place of what the game's map marks its rooms with: the 435 cache's objects, and where its rooms are in the map, which has
 * all of them once for each style, on ground of its own. Jagex names the pieces of each after the town it is from.
 */
export interface Style {
    name: string;
    /** The Construction level it takes, and what the estate agent asks for it (Jagex's manual, article 2557, 28 August 2006). */
    needs: number;
    cost: number;
    /** Its rooms in the map: how far east of the rooms of basic wood, and on which level. */
    east: number;
    level: number;
    wall: number;
    window: number;
    /** The place for a chapel's window, which the map has in place of its own (poh_chapelwindow_hotspot_rimmington). */
    chapelWindow: number;
    /** The place for a throne room's floor (poh_throne_room_3_rimmington). */
    throneFloor: number;
    /** The leaves of its double doors, by the half of the doorway each hangs in. */
    doors: Record<number, number>;
    /** What is played as the house is put together. */
    jingle: string;
}

/** A window yet without a style. */
export const WINDOW_SPACE = 13830;

/** The two leaves of a doorway in the dungeon, which has them alike for every style, and no doors: what is not open there is wall (recorded). */
export const DUNGEON_DOORWAY = 15317;

const NEXT_SQUARE = 64;

export const styles: Record<string, Style> = {
    // poh_hotspot_doorl_rimmington and village_door_l, and so on; poh_rimmington, recorded for a house of basic wood that stands in Brimhaven
    basic_wood: {
        name: 'Basic wood',
        needs: 1,
        cost: 5000,
        east: 0,
        level: 0,
        wall: 13098,
        window: 13099,
        chapelWindow: 13730,
        throneFloor: 15427,
        doors: { 15313: 13100, 15314: 13101 },
        jingle: 'rs:jingle_20',
    },
    // poh_hotspot_doorl_lumbridge and poordoor_double_inner; poh_lumbridge
    basic_stone: {
        name: 'Basic stone',
        needs: 10,
        cost: 5000,
        east: 0,
        level: 1,
        // brickwall_nosharelight, for the rooms' own 1902: the client lights a wall that shares its light only as the map loads, and leaves one put there later black
        wall: 13090,
        window: 13091,
        chapelWindow: 13728,
        throneFloor: 15428,
        doors: { 15307: 13094, 15308: 13096 },
        jingle: 'rs:jingle_23',
    },
    // poh_hotspot_doorl_pollnivneach and desert_door_l; poh_pollniveach
    whitewashed_stone: {
        name: 'Whitewashed stone',
        needs: 20,
        cost: 7500,
        east: 0,
        level: 2,
        // desertwall_nosharelight, for the rooms' own 1415
        wall: 13010,
        window: 13005,
        chapelWindow: 13732,
        throneFloor: 15429,
        doors: { 15309: 13006, 15310: 13007 },
        jingle: 'rs:jingle_18',
    },
    // poh_hotspot_doorl_rellekka and rellekka_poh_doubledoorl; poh_rellekka
    fremennik_wood: {
        name: 'Fremennik-style wood',
        needs: 30,
        cost: 10_000,
        east: 0,
        level: 3,
        wall: 13111,
        window: 13112,
        chapelWindow: 13729,
        throneFloor: 15430,
        doors: { 15311: 13109, 15312: 13107 },
        jingle: 'rs:jingle_19',
    },
    // poh_hotspot_doorl_brimhaven and timberwall_doorl; poh_brimhaven
    tropical_wood: {
        name: 'Tropical wood',
        needs: 40,
        cost: 15_000,
        east: NEXT_SQUARE,
        level: 0,
        wall: 13011,
        window: 10816,
        chapelWindow: 13733,
        throneFloor: 15431,
        doors: { 15305: 13016, 15306: 13015 },
        jingle: 'rs:jingle_16',
    },
    // poh_hotspot_doorl_yanille and yanille_poh_double_doorl; poh_yanille
    fancy_stone: {
        name: 'Fancy stone',
        needs: 50,
        cost: 25_000,
        east: NEXT_SQUARE,
        level: 1,
        wall: 13116,
        window: 13117,
        chapelWindow: 13731,
        throneFloor: 15432,
        doors: { 15315: 13119, 15316: 13118 },
        jingle: 'rs:jingle_22',
    },
};

/** Where the map has a piece of a house of this style, by where it has it for basic wood. */
export const inStyle = ({ east, level }: Style, { x, y }: { x: number; y: number }): { x: number; y: number; level: number } => ({
    x: x + east,
    y,
    level,
});
