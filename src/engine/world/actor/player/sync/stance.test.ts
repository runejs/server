import { DEFAULT_STANCE, stanceAnimations } from './stance';

describe('the stance a weapon gives', () => {
    it('is the human one with nothing wielded or a weapon that names none', () => {
        expect(stanceAnimations(undefined)).toEqual([...DEFAULT_STANCE]);
        expect(stanceAnimations({ attack: { crush: 401 }, block: 403 })).toEqual([...DEFAULT_STANCE]);
    });

    it("takes the weapon's stand, walk and run in their places", () => {
        expect(stanceAnimations({ attack: { crush: 419 }, block: 420, stand: 813 })).toEqual([813, 823, 819, 820, 821, 822, 824]);
        expect(stanceAnimations({ attack: {}, block: 0, stand: 1, walk: 2, run: 3 })).toEqual([1, 823, 2, 820, 821, 822, 3]);
    });
});
