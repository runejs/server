import * as fletching from '../../../../data/config/fletching.json';

/**
 * Jagex's own tables of 2006 (the RuneScape manual at the Internet Archive): Fletching - Making Arrows (article 1954), Making Bows
 * (1955) and Making Darts (1959), 2 November 2006, and Making Crossbows (2737), 27 February 2007.
 */
describe("Jagex's Fletching tables", () => {
    const cuts = fletching.logs.flatMap(
        ({ shortbow, longbow }: { shortbow?: Cut; longbow?: Cut }) => [shortbow, longbow].filter(Boolean) as Cut[],
    );
    type Cut = { item: string; level: number; xp: number };

    it.each([
        ['shortbow', 5, 5],
        ['longbow', 10, 10],
        ['oak_shortbow', 20, 16.5],
        ['oak_longbow', 25, 25],
        ['willow_shortbow', 35, 33.3],
        ['willow_longbow', 40, 41.5],
        ['maple_shortbow', 50, 50],
        ['maple_longbow', 55, 58.3],
        ['yew_shortbow', 65, 68.5],
        ['yew_longbow', 70, 75],
        ['magic_shortbow', 80, 83.3],
        ['magic_longbow', 85, 91.5],
    ])('%s: level %d, %d to cut and as much to string', (bow, level, xp) => {
        const unstrung = `rs:${bow}_u`;
        expect(cuts.find(({ item }) => item === unstrung)).toMatchObject({ level, xp });
        expect(fletching.stringing.find(({ item }) => item === unstrung)).toMatchObject({ product: `rs:${bow}`, level, xp });
    });

    it('fifteen arrow shafts of a log 5, a feather on each 1', () => {
        expect(fletching.logs[0].shafts).toBe(15);
        expect(fletching.shaftsXp).toBe(5);
        expect(fletching.headlessXpEach).toBe(1);
    });

    it.each([
        ['bronze', 1, 1.3, 1, 1.8],
        ['iron', 15, 2.5, 22, 3.8],
        ['steel', 30, 5, 37, 7.5],
        ['mithril', 45, 7.5, 52, 11.2],
        ['adamant', 60, 10, 67, 15],
        ['rune', 75, 12.5, 81, 18.8],
    ])('%s arrows at %d for %d, darts at %d for %d', (metal, arrowLevel, arrowXp, dartLevel, dartXp) => {
        expect(fletching.arrows.find(({ product }) => product === `rs:${metal}_arrow`)).toMatchObject({ level: arrowLevel, xp: arrowXp });
        expect(fletching.darts.find(({ product }) => product === `rs:${metal}_dart`)).toMatchObject({ level: dartLevel, xp: dartXp });
    });

    it('ogre arrows: shafts 1.6, four feathers 0.9 and the tip 1, two to six of a log, at level 5', () => {
        const { level, shafts, flight, arrows } = fletching.ogre;
        expect({ level, shafts, flight, arrows }).toMatchObject({
            level: 5,
            shafts: { min: 2, max: 6, xpEach: 1.6 },
            flight: { feathersEach: 4, xpEach: 0.9 },
            arrows: { xpEach: 1 },
        });
    });

    it.each([
        ['wooden_stock', 'bronze_limbs', 9, 6],
        ['oak_stock', 'blurite_limbs', 24, 16],
        ['willow_stock', 'iron_limbs', 39, 22],
        ['teak_stock', 'steel_limbs', 46, 27],
        ['maple_stock', 'mithril_limbs', 54, 32],
        ['mahogany_stock', 'adamantite_limbs', 61, 41],
        ['yew_stock', 'runite_limbs', 69, 50],
    ])('%s with %s: level %d, %d for the stock, twice that for the limbs, and as much again for the string', (stock, limbs, level, xp) => {
        const cut = fletching.logs.map(log => (log as { stock?: Cut }).stock).find(made => made?.item === `rs:${stock}`);
        expect(cut).toMatchObject({ level, xp });
        const joined = fletching.limbs.find(row => row.stock === `rs:${stock}`)!;
        expect(joined).toMatchObject({ limbs: `rs:${limbs}`, level, xp: xp * 2 });
        expect(fletching.crossbowStringing.find(({ item }) => item === joined.product)).toMatchObject({ level, xp });
    });
});
