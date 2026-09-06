import { deepMerge } from './objects';

describe('deepMerge', () => {
    it('lets the first object win and the second fill the gaps', () => {
        expect(deepMerge({ a: 1, b: undefined }, { a: 2, b: 3, c: 4 })).toEqual({ a: 1, b: 3, c: 4 });
    });

    it('treats false and 0 as values, not gaps', () => {
        expect(deepMerge({ tradable: false, speed: 0 }, { tradable: true, speed: 4 })).toEqual({ tradable: false, speed: 0 });
    });

    it('merges nested objects field by field', () => {
        expect(deepMerge({ bonuses: { stab: 0 } }, { bonuses: { stab: 5, slash: 3 } })).toEqual({ bonuses: { stab: 0, slash: 3 } });
    });

    it('unions arrays and keeps the order of the first', () => {
        expect(deepMerge(['legs', 'metal'], ['metal', 'equipment'])).toEqual(['legs', 'metal', 'equipment']);
        expect(deepMerge({ groups: ['a'] }, { groups: ['b'] })).toEqual({ groups: ['a', 'b'] });
    });

    it('returns the other side when one is missing', () => {
        expect(deepMerge(undefined, { a: 1 })).toEqual({ a: 1 });
        expect(deepMerge({ a: 1 }, null)).toEqual({ a: 1 });
    });
});
