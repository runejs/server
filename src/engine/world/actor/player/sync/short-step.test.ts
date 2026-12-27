import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { type Standing, isShortStep } from './short-step';

const world = {} as WorldInstance;
const at = (x: number, y: number, level = 0, instance = world): Standing => ({ position: new Position(x, y, level), instance });

describe('a player whom a script puts on another tile', () => {
    const seen = at(2801, 9589);

    it('is walked there by the clients, up to two tiles', () => {
        expect(isShortStep(seen, at(2802, 9589))).toBe(true);
        expect(isShortStep(seen, at(2799, 9591))).toBe(true);
    });

    it('appears there from further off, from another floor, and out of another copy of the world', () => {
        expect(isShortStep(seen, at(2804, 9589))).toBe(false);
        expect(isShortStep(seen, at(2801, 9589, 3))).toBe(false);
        expect(isShortStep(seen, at(2802, 9589, 0, {} as WorldInstance))).toBe(false);
    });

    it('appears where nobody has seen them yet', () => {
        expect(isShortStep(null, seen)).toBe(false);
    });
});
