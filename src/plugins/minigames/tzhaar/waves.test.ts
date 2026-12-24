import { JAD, LAST_WAVE, STARTS, TOKKUL_FOR_ALL, monstersOf, placesOf, tokkulFor } from './waves';

/**
 * Two whole runs as recorded in OSRS (capture 3276, the first beginning at the round's first place, the second at its ninth): each
 * wave's monsters by a letter, the second of a kind by its capital, and the place each came up at: 1 south-east, 2 the middle,
 * 3 south-west, 4 north-west, 5 south.
 */
const LETTERS: Record<string, string> = {
    'rs:tz_kih:2734': 'k',
    'rs:tz_kih:2735': 'K',
    'rs:tz_kek:2736': 'e',
    'rs:tz_kek:2737': 'E',
    'rs:tok_xil:2739': 'x',
    'rs:tok_xil:2740': 'X',
    'rs:yt_mejkot': 'm',
    'rs:yt_mejkot:2742': 'M',
    'rs:ket_zek': 'z',
    'rs:ket_zek:2744': 'Z',
    'rs:tztok_jad': 'J',
};
const PLACES: Record<string, number> = { '2418,5081': 1, '2398,5086': 2, '2378,5071': 3, '2378,5106': 4, '2403,5071': 5 };
const RECORDED: [number, string][] = [
    [
        0,
        'k1 K2k3 e2 e4k3 K5e3k1 E5e1 x5 k2x4 K3k1x2 e3x1 e5k4x3 K5e4k2x5 E5e2x4 X5x2 m5 k3m1 K4k2m3 e4m2 e3k1m4 K4e1k5m3 E4e5m1 m5x4 k1m4x2 K5k3m2x1 e5m1x3 e4k2m3x5 K1e2k5m5x4 E1e5m4x2 X1m2x5 M1m5 z1 k2z3 K3k4z2 e3z4 e1k5z3 K2e5k4z1 E2e4z5 x2z4 k3x1z2 K4k5x3z1 e4x5z3 e2k5x4z5 K3e5k1x2z4 E3e1x5z2 X3x1z5 m3z1 k4m2z3 K1k3m4z2 e1m3z4 e5k4m1z3 K1e4k2m5z1 E1e2m4z5 m2x1z4 k5m1x3z2 K2k4m3x5z1 e2m5x4z3 e5k1m4x2z5 K2e1k3m2x5z4 E2e3m5x1z2 X2m1x3z5 M2m3z1 Z2z3 J2',
    ],
    [
        8,
        'k2 K3k1 e3 e5k4 K5e4k2 E5e2 x5 k3x1 K4k2x3 e4x2 e3k1x4 K4e1k5x3 E4e5x1 X4x5 m4 k1m2 K5k3m1 e5m3 e4k2m5 K1e2k5m4 E1e5m2 m5x1 k2m1x3 K3k4m3x2 e3m2x4 e1k5m4x3 K2e5k4m3x1 E2e4m1x5 X2m5x4 M2m4 z2 k3z1 K4k5z3 e4z5 e2k5z4 K3e5k1z2 E3e1z5 x3z1 k4x2z3 K1k3x4z2 e1x3z4 e5k4x1z3 K1e4k2x5z1 E1e2x4z5 X1x2z4 m1z2 k5m3z1 K2k4m5z3 e2m4z5 e5k1m2z4 K2e1k3m5z2 E2e3m1z5 m3x2z1 k3m2x4z3 K5k1m4x3z2 e5m3x1z4 e4k2m1x5z3 K3e2k1m5x4z1 E3e1m4x2z5 X3m2x1z4 M3m1z2 Z3z1 J3',
    ],
];

const asRecorded = (start: number): string => {
    const waves: string[] = [];
    for (let wave = 1; wave <= LAST_WAVE; wave++) {
        const places = placesOf(start, wave).map(({ x, y }) => PLACES[`${x},${y}`]);
        waves.push(
            monstersOf(wave)
                .map((npc, index) => `${LETTERS[npc]}${places[index]}`)
                .sort()
                .join(''),
        );
    }
    return waves.join(' ');
};

describe('the waves of the Fight Cave', () => {
    it.each(RECORDED)('come and stand as in the run recorded from place %i', (start, recorded) => {
        expect(asRecorded(start)).toBe(recorded);
    });

    it('end in TzTok-Jad, wherever a run begins', () => {
        expect(STARTS).toBe(15);
        expect(monstersOf(62)).toEqual(['rs:ket_zek', 'rs:ket_zek:2744']);
        expect(monstersOf(LAST_WAVE)).toEqual([JAD]);
    });

    it('pay the more the further one gets, and 8,032 for them all', () => {
        expect([0, 1, 2, 62, 63].map(tokkulFor)).toEqual([0, 0, 6, 3906, 4032]);
        expect(TOKKUL_FOR_ALL).toBe(8032);
    });
});
