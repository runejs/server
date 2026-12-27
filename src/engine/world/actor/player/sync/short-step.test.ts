import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { Player } from '../player';
import { type Standing, isGlided, isShortStep } from './short-step';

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

describe('a player who glides', () => {
    const seen = at(3440, 3329);
    const to = (x: number, y: number, more: object = {}) =>
        Object.getOwnPropertyDescriptor(Player.prototype, 'appearsAnew')!.get!.call({
            ...at(x, y),
            lastSeen: seen,
            metadata: { teleporting: true },
            updateFlags: { exactMove: {} },
            appearsAtOnce: false,
            ...more,
        });

    it('is left to the clients as far as they can be: they would else be seen across, and back again, before they leap', () => {
        // The broken bridge in Mort Myre, a pipe, the longest rope swing
        expect([to(3440, 3331), to(3440, 3332), to(3440, 3324), to(3440, 3337)]).toEqual([false, false, false, false]);
        expect(isGlided(seen, at(3440, 3338))).toBe(false);
        expect(to(3440, 3338)).toBe(true);
    });

    it('appears where a script has them appear, and from another floor', () => {
        expect(to(3440, 3331, { appearsAtOnce: true })).toBe(true);
        expect(to(3440, 3331, { position: new Position(3440, 3331, 1) })).toBe(true);
    });

    it('appears three tiles off when it is no glide', () => {
        expect(to(3440, 3332, { updateFlags: { exactMove: null } })).toBe(true);
    });
});
