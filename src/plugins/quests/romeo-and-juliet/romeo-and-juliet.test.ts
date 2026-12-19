import { cutsceneProblems, stageBounds } from '@engine/world/actor/player/cutscene/problems';
import { CRYPT_CUTSCENE, JULIET_CUTSCENE } from './cutscenes';

describe('Romeo & Juliet cutscenes', () => {
    it.each([
        ['the balcony', JULIET_CUTSCENE],
        ['the crypt', CRYPT_CUTSCENE],
    ])('%s has no problems', (_name, cutscene) => {
        expect(cutsceneProblems(cutscene)).toEqual([]);
    });

    it('plays the balcony upstairs in Juliet’s house, the crypt in its cutscene-only map', () => {
        expect(stageBounds(JULIET_CUTSCENE)).toMatchObject({ level: 1 });
        expect(stageBounds(CRYPT_CUTSCENE)).toMatchObject({ x: 2320, y: 4632, level: 0 });
    });
});
