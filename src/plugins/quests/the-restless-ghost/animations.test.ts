import { Js5Store } from '@engine/cache/js5';
import { decodeSequenceFile } from '@engine/cache/sequence-codec';
import { decodeSpotAnimFile } from '@engine/cache/spotanim-codec';
import {
    GHOST_APPEAR,
    GHOST_APPEAR_CYCLES,
    GHOST_VANISH,
    GHOST_VANISH_CYCLES,
    SKELETON_GET_UP,
    SKELETON_GET_UP_CYCLES,
    WHIRLWIND,
    WHIRLWIND_CYCLES,
    WHIRLWIND_SEQUENCE,
    ticksOf,
} from './animations';

describe("The Restless Ghost's animations", () => {
    const store = Js5Store.open('cache');
    const sequences = store.groupFiles(2, 12);
    const lengths = (id: number): number[] => (decodeSequenceFile(id, sequences.get(id)!, '435').frames ?? []).map(frame => frame.length);
    const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

    it('run as long as the 435 cache says', () => {
        expect(sum(lengths(GHOST_APPEAR))).toBe(GHOST_APPEAR_CYCLES);
        expect(sum(lengths(SKELETON_GET_UP))).toBe(SKELETON_GET_UP_CYCLES);
        expect(sum(lengths(WHIRLWIND_SEQUENCE))).toBe(WHIRLWIND_CYCLES);
    });

    it('count the vanish up to its held last frame', () => {
        const vanish = lengths(GHOST_VANISH);
        expect(vanish[vanish.length - 1]).toBe(10_000);
        expect(sum(vanish.slice(0, -1))).toBe(GHOST_VANISH_CYCLES);
    });

    it('play the whirlwind with its own sequence', () => {
        const file = store.groupFiles(2, 13).get(WHIRLWIND)!;
        expect(decodeSpotAnimFile(WHIRLWIND, file)).toMatchObject({ model: 14997, sequence: WHIRLWIND_SEQUENCE });
    });

    it('round up to whole ticks', () => {
        expect([GHOST_APPEAR_CYCLES, GHOST_VANISH_CYCLES, SKELETON_GET_UP_CYCLES, WHIRLWIND_CYCLES].map(ticksOf)).toEqual([2, 2, 3, 2]);
    });
});
