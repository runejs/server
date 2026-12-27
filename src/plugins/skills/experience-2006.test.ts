import * as fishing from '../../../data/config/fishing.json';
import * as herblore from '../../../data/config/herblore.json';
import * as thieving from '../../../data/config/thieving.json';

/**
 * Levels and experience as Jagex's own manual of 2 November 2006 has them, which goes before the fan guides of those weeks: all it
 * lists of the fish (articles 1857 and 1858), and what else once followed the guides, or another source, instead.
 */
describe("experience as Jagex's manual has it", () => {
    it.each([
        ['rs:raw_shrimp', 1, 10],
        ['rs:raw_karambwanji', 5, 5],
        ['rs:raw_sardine', 5, 20],
        ['rs:raw_herring', 10, 30],
        ['rs:raw_anchovies', 15, 40],
        ['rs:raw_trout', 20, 50],
        ['rs:raw_pike', 25, 60],
        ['rs:raw_slimy_eel', 28, 65],
        ['rs:raw_salmon', 30, 70],
        ['rs:frog_spawn', 33, 75],
        ['rs:raw_tuna', 35, 80],
        ['rs:raw_cave_eel', 38, 80],
        ['rs:raw_lobster', 40, 90],
        ['rs:raw_swordfish', 50, 100],
        ['rs:raw_lava_eel', 53, 60],
        ['rs:raw_monkfish', 62, 120],
        ['rs:raw_karambwan', 65, 105],
        ['rs:raw_shark', 76, 110],
    ] as const)('%s: Fishing %d, %d experience', (key, level, xp) => {
        expect(fishing.fish[key]).toMatchObject({ level, xp });
    });

    it.each([
        ['rs:casket', 16, 10],
        ['rs:raw_mackerel', 16, 20],
        ['rs:oyster', 16, 10],
        ['rs:seaweed', 16, 1],
        ['rs:raw_cod', 23, 45],
        ['rs:raw_bass', 46, 100],
    ])('%s from the big net: Fishing %d, %d experience', (key, level, xp) => {
        const rows = fishing.methods.big_net.haul.filter(({ item }) => item === key);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(row => row.level === level && row.xp === xp)).toBe(true);
    });

    it('the chests: Thieving levels and experience (article 2011)', () => {
        expect(thieving.chests.map(({ level, xp }) => [level, xp])).toEqual([
            [13, 7.5],
            [28, 25],
            [43, 125],
            [47, 150],
            [59, 250],
            [72, 500],
        ]);
    });

    it.each([
        ['rs:superantipoison_3', 48, 106.3],
        ['rs:weapon_poison', 60, 137.5],
        ['rs:antidote_plus_4', 68, 155],
        ['rs:antidote_plus_plus_4', 79, 177.5],
        ['rs:weapon_poison_plus', 73, 165],
        ['rs:weapon_poison_plus_plus', 82, 190],
    ])('%s: Herblore %d, %d experience', (product, level, xp) => {
        const brews = Object.values(herblore)
            .filter(Array.isArray)
            .flat()
            .filter(brew => 'product' in brew && brew.product === product);
        expect(brews).toEqual([expect.objectContaining({ level, xp })]);
    });
});
