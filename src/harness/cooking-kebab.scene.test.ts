import { Kitchen } from './cooking-kitchen';

const ITEMS = { tomato: 'rs:tomato', onion: 'rs:onion', 'ugthanki meat': 'rs:ugthanki_meat' } as const;
type Part = keyof typeof ITEMS;
/** What a mixture is called by what is in it, in 2004scape's words. */
const CALLED: Record<string, string> = {
    tomato: 'tomato',
    onion: 'onion',
    'ugthanki meat': 'meat',
    'onion,tomato': 'tomato and onion',
    'onion,ugthanki meat': 'meat and onion',
    'tomato,ugthanki meat': 'meat and tomato',
};

/** The ugthanki kebab (2004scape's ugthanki_kebab.rs2) and the baked potato's toppings (its potatoes.rs2, the wiki's levels). */
describe('members made by hand', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(102);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    it.each<[Part, Part, Part]>([
        ['tomato', 'onion', 'ugthanki meat'],
        ['tomato', 'ugthanki meat', 'onion'],
        ['onion', 'tomato', 'ugthanki meat'],
        ['onion', 'ugthanki meat', 'tomato'],
        ['ugthanki meat', 'tomato', 'onion'],
        ['ugthanki meat', 'onion', 'tomato'],
    ])('mixes %s, %s and %s for a kebab', async (first, second, third) => {
        await kitchen.carry('rs:knife', 'rs:bowl', ITEMS[first], ITEMS[second], ITEMS[third], 'rs:pitta_bread');
        const mixture = () => kitchen.held.find(key => /chopped_|onion_tomato|ugthanki_onion|ugthanki_tomato|kebab_mix/.test(key))!;
        expect(await kitchen.use(ITEMS[first], 'rs:bowl')).toEqual([`You cut the ${first} into the bowl.`]);
        expect(await kitchen.use(ITEMS[second], mixture())).toEqual([`You add the ${second} into the ${CALLED[first]} mixture.`]);
        const both = CALLED[[first, second].sort().join(',')];
        expect(await kitchen.use(ITEMS[third], mixture())).toEqual([`You add the ${third} into the ${both} mixture.`]);
        const before = kitchen.experience;
        expect(await kitchen.use('rs:kebab_mix', 'rs:pitta_bread')).toEqual([
            'You put the mixture into the pitta bread.',
            'You make a delicious ugthanki kebab.',
        ]);
        expect([...kitchen.held].sort()).toEqual(['rs:bowl', 'rs:knife', 'rs:ugthanki_kebab']);
        expect(kitchen.experience - before).toBeCloseTo(40, 5);
    });

    it('needs a knife, and no more of what is in it', async () => {
        await kitchen.carry('rs:bowl', 'rs:onion');
        expect(await kitchen.use('rs:onion', 'rs:bowl')).toEqual(['You need a knife to cut up the onion.']);
        expect(kitchen.held).toEqual(['rs:bowl', 'rs:onion']);
        await kitchen.carry('rs:knife', 'rs:chopped_onion', 'rs:onion');
        expect(await kitchen.use('rs:onion', 'rs:chopped_onion')).toEqual(['This mixture already contains enough onion.']);
        expect(kitchen.held).toHaveLength(3);
    });

    it('comes out smelling for a poor cook, with no experience', async () => {
        kitchen.setLevel(1);
        const before = kitchen.experience;
        const made = new Set<string>();
        for (let tries = 0; tries < 12 && !made.has('rs:ugthanki_kebab:1883'); tries++) {
            await kitchen.carry('rs:kebab_mix', 'rs:pitta_bread');
            const said = await kitchen.use('rs:kebab_mix', 'rs:pitta_bread');
            made.add(kitchen.held.find(key => key !== 'rs:bowl')!);
            if (made.has('rs:ugthanki_kebab:1883')) {
                expect(said[1]).toBe('You make an ugthanki kebab.');
                expect((kitchen.experience - before) % 40).toBe(0);
            }
        }
        expect(made).toContain('rs:ugthanki_kebab:1883');
    });

    it('bakes a potato on a range only, then butters it and adds cheese', async () => {
        await kitchen.carry('rs:potato', 'rs:butter', 'rs:cheese');
        await kitchen.use('rs:potato', 'fire', 4);
        expect(await kitchen.box()).toContain('This has to be cooked on a range.');
        await kitchen.carry('rs:potato', 'rs:butter', 'rs:cheese');
        const before = kitchen.experience;
        await kitchen.use('rs:potato', 'range', 6);
        expect(kitchen.held).toContain('rs:baked_potato');
        expect(await kitchen.use('rs:butter', 'rs:baked_potato')).toEqual([]);
        expect(await kitchen.use('rs:cheese', 'rs:baked_potato_with_butter')).toEqual([]);
        expect(kitchen.held).toEqual(['rs:baked_potato_with_butter_and_cheese']);
        expect(kitchen.experience - before).toBeCloseTo(95, 5);
    });

    it.each([
        ['rs:butter', 'rs:baked_potato', 39, 'a Potato with butter'],
        ['rs:cheese', 'rs:baked_potato_with_butter', 47, 'a Potato with cheese'],
    ])('does not add %s to %s below level %i', async (topping, potato, level, called) => {
        kitchen.setLevel(level - 1);
        await kitchen.carry(topping, potato);
        await kitchen.use(topping, potato);
        expect(await kitchen.box()).toContain(`You need a Cooking level of ${level} to make ${called}.`);
        expect(kitchen.held).toEqual([topping, potato]);
    });
});
