import { isSolved, turn } from './maze-puzzles.plugin';

describe("the maze's nine knobs", () => {
    it('turn the way they are clicked, and those joined to them the other way', () => {
        const knobs = Array<number>(9).fill(0);
        const shown: [number, number][] = [];
        turn(knobs, 4, 1, (knob, seq) => shown.push([knob, seq]));
        expect(knobs).toEqual([0, 3, 0, 3, 1, 3, 0, 3, 0]);
        // Up to the right, and up to the left
        expect(shown).toEqual([
            [4, 2222],
            [3, 2229],
            [7, 2229],
            [5, 2229],
            [1, 2229],
        ]);
    });

    it('come back up by the same clicks the other way about, in any order', () => {
        const knobs = Array<number>(9).fill(0);
        const clicks = [0, 4, 4, 8, 1, 3];
        for (const knob of clicks) turn(knobs, knob, 1);
        expect(isSolved(knobs)).toBe(false);
        for (const knob of clicks) turn(knobs, knob, -1);
        expect(isSolved(knobs)).toBe(true);
    });
});
