import * as fishing from '../../../data/config/fishing.json';
import * as herblore from '../../../data/config/herblore.json';

/**
 * Levels and experience where other sources differ from the guides of late 2006 (Tip.It's of October and November, and
 * Salmoneus's of November), which these follow.
 */
describe('experience as the guides of late 2006 have it', () => {
    it.each([
        ['rs:raw_karambwanji', 5, 10],
        ['rs:raw_slimy_eel', 28, 65],
        ['rs:raw_cave_eel', 38, 80],
    ] as const)('%s: Fishing %d, %d experience', (key, level, xp) => {
        expect(fishing.fish[key]).toMatchObject({ level, xp });
    });

    it.each([
        ['rs:superantipoison_3', 48, 106.3],
        ['rs:weapon_poison', 60, 137.5],
    ])('%s: Herblore %d, %d experience', (product, level, xp) => {
        const brews = Object.values(herblore)
            .filter(Array.isArray)
            .flat()
            .filter(brew => 'product' in brew && brew.product === product);
        expect(brews).toEqual([expect.objectContaining({ level, xp })]);
    });
});
