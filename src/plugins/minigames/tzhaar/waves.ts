/**
 * The 63 waves of the TzHaar Fight Cave: what comes in each and where it stands. Five whole runs recorded in OSRS (captures 3276
 * twice, 83, 1141 and 552), 315 waves, follow this without one exception.
 *
 * UNVERIFIED (TZ-3): that the places went round so in 2006. OSRS mended on 20 August 2015 that "two positions were almost never
 * used". A film before 2007 with the minimap as several waves begin would settle it.
 */
export interface Tile {
    x: number;
    y: number;
}

/** The leash of whatever comes: it goes after the player wherever in the cave they are. */
export const FROM_ANYWHERE = 100;

/** The kinds, by combat level, and the two NPCs there are of each: the second of a kind in one wave is the other. */
const KINDS = [
    { waves: 31, npcs: ['rs:ket_zek', 'rs:ket_zek:2744'] },
    { waves: 15, npcs: ['rs:yt_mejkot', 'rs:yt_mejkot:2742'] },
    { waves: 7, npcs: ['rs:tok_xil:2739', 'rs:tok_xil:2740'] },
    { waves: 3, npcs: ['rs:tz_kek:2736', 'rs:tz_kek:2737'] },
    { waves: 1, npcs: ['rs:tz_kih:2734', 'rs:tz_kih:2735'] },
];
export const JAD = 'rs:tztok_jad';
export const LAST_WAVE = 63;
/** What a dead Tz-Kek falls into, two of them. */
export const SMALL_TZ_KEK = 'rs:tz_kek:2738';
export const HEALER = 'rs:yt_hurkot';
/** Everything that comes into the cave. */
export const MONSTERS = [...KINDS.flatMap(({ npcs }) => npcs), SMALL_TZ_KEK, JAD, HEALER];

/**
 * What comes in a wave, the biggest first. Each kind first comes alone, in the wave its `waves` says, which is one more than twice
 * the kind below it: a wave is a number, and its monsters add up to it, never more than two of a kind.
 */
export const monstersOf = (wave: number): string[] => {
    if (wave === LAST_WAVE) {
        return [JAD];
    }
    const monsters: string[] = [];
    let left = wave;
    for (const { waves, npcs } of KINDS) {
        for (const npc of npcs) {
            if (left >= waves) {
                monsters.push(npc);
                left -= waves;
            }
        }
    }
    return monsters;
};

const SE: Tile = { x: 2418, y: 5081 };
const C: Tile = { x: 2398, y: 5086 };
const SW: Tile = { x: 2378, y: 5071 };
const NW: Tile = { x: 2378, y: 5106 };
const S: Tile = { x: 2403, y: 5071 };
const ROUND = [SE, SW, C, NW, SW, SE, S, NW, C, SE, SW, S, NW, C, S];

/** The outer places, by which TzTok-Jad's healers come in, wherever he stands himself (recorded five times). */
export const HEALERS_COME_AT = [SE, S, NW, SW];

/** How many places a run may begin at. */
export const STARTS = ROUND.length;

/** Where the monsters of a wave stand, in their order: each wave begins a place further on in the round than the one before. */
export const placesOf = (start: number, wave: number): Tile[] =>
    monstersOf(wave).map((_, index) => ROUND[(start + wave - 1 + index) % ROUND.length]);

/**
 * The TokKul for a run that ended in a wave: "the further you get the more" (Jagex's manual, article 1991). The wave one is in counts,
 * times one more: 4,032 to one who fell to TzTok-Jad (on film: video 1cMwG6Azkcw, 9 July 2006, at 4:20).
 *
 * UNVERIFIED (TZ-2): that the first wave pays nothing, as its words are "Well I suppose you tried" and name no reward; and that one who
 * takes the way out is paid like one who falls. A film before 2007 of either would settle it.
 */
export const tokkulFor = (wave: number): number => (wave > 1 ? wave * (wave + 1) : 0);

/** And for all of them, TzTok-Jad beaten: 8,032 (the RuneScape wiki of 2006; the manual has it as 8000). */
export const TOKKUL_FOR_ALL = tokkulFor(LAST_WAVE) + 4000;
