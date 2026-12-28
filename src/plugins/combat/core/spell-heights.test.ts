import { spellByKey } from './spells';

describe('how high a spell is seen', () => {
    const heights = (key: string): (number | undefined)[] => {
        const { castHeight, impactHeight } = spellByKey(key)!.graphics;
        return [castHeight, impactHeight];
    };

    it('glows higher over who casts a binding spell, and has the roots of Entangle lower', () => {
        expect(['rs:bind', 'rs:snare', 'rs:entangle'].map(heights)).toEqual([
            [120, undefined],
            [120, undefined],
            [120, 100],
        ]);
    });

    it('is as high as any other otherwise', () => {
        expect(['rs:fire_strike', 'rs:curse', 'rs:stun'].map(heights)).toEqual(Array(3).fill([undefined, undefined]));
    });
});
