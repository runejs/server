import { Position } from '@engine/world/position';
import { SHOUTS, sideBySide } from './quarrel';

describe('the goblins’ quarrel', () => {
    const here = new Position(2956, 3498, 0);

    it.each([
        ['beside', 2957, 3498, 0, true],
        ['in front', 2956, 3497, 0, true],
        ['diagonally off', 2957, 3499, 0, false],
        ['two tiles off', 2958, 3498, 0, false],
        ['on the same tile', 2956, 3498, 0, false],
        ['on another floor', 2957, 3498, 1, false],
    ])('takes one %s: %i,%i,%i', (_where, x, y, level, takes) => {
        expect(sideBySide(here, new Position(x, y, level))).toBe(takes);
    });

    it('gives each colour five shouts of its own, all ten of the transcript', () => {
        expect(new Set([...SHOUTS.red, ...SHOUTS.green]).size).toBe(10);
        expect([SHOUTS.red.length, SHOUTS.green.length]).toEqual([5, 5]);
    });
});
