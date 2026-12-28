import { gameId } from '@engine/config/item-keys';
import { HATS, HIGHEST, hatsFor, rankOf } from './ranks';

describe('the ranks of a chompy hunter', () => {
    it.each([
        [0, 'Ogre Novice'],
        [4, 'Ogre Novice'],
        [5, 'Beginner'],
        [15, 'Ogre Learner'],
        [29, 'Learner'],
        [30, 'Ogre Bowman'],
        [699, 'Ogre Bowmaster'],
        [700, 'Bowmaster'],
        [3_999, 'Expert Ogre Dragon Archer'],
        [100_000, 'Expert Dragon Archer'],
    ])('are for %i kills: %s', (kills, called) => {
        expect(rankOf(kills)).toBe(called);
    });

    it('have eighteen hats in their order, one after another in the cache', () => {
        expect(HATS.map(({ item }) => gameId(item))).toEqual(Array.from({ length: 18 }, (_, nth) => 2978 + nth));
        expect(HATS.map(({ kills }) => kills)).toEqual([...HATS.map(({ kills }) => kills)].sort((a, b) => a - b));
        expect(HIGHEST.kills).toBe(4_000);
    });

    it('give no hat before thirty, and all those one has passed after', () => {
        expect(hatsFor(29)).toEqual([]);
        expect(hatsFor(95).map(({ called }) => called)).toEqual(['Ogre Bowman', 'Bowman', 'Ogre Yeoman', 'Yeoman', 'Ogre Marksman']);
    });
});
