import { Kitchen } from './cooking-kitchen';

/**
 * A pie from its dough to the oven: pastry in a dish makes a shell, the shell is filled, and the range bakes it (2004scape's
 * pies.rs2; the wiki's levels and experience). A burnt one is emptied out of its dish.
 */
describe('pies', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(92);
    }, 240_000);
    afterAll(() => kitchen.close());

    it('put pastry in a dish for a shell', async () => {
        await kitchen.carry('rs:pastry_dough', 'rs:pie_dish');
        expect(await kitchen.use('rs:pastry_dough', 'rs:pie_dish')).toEqual([
            'You put the pastry dough into the pie dish to make a pie shell.',
        ]);
        expect(kitchen.held).toEqual(['rs:pie_shell']);
    });

    it.each([
        [
            'rs:redberries',
            'redberries',
            'rs:uncooked_berry_pie',
            'rs:redberry_pie:0',
            78,
            'You successfully bake a delicious redberry pie.',
        ],
        ['rs:cooked_meat', 'meat', 'rs:uncooked_meat_pie', 'rs:meat_pie:0', 110, 'You successfully bake a tasty meat pie.'],
        ['rs:chicken', 'meat', 'rs:uncooked_meat_pie', 'rs:meat_pie:0', 110, 'You successfully bake a tasty meat pie.'],
        [
            'rs:cooking_apple',
            'cooking apple',
            'rs:uncooked_apple_pie',
            'rs:apple_pie:0',
            130,
            'You successfully bake a traditional apple pie.',
        ],
    ])('fill a shell with %s and bake it', async (filling, called, raw, baked, experience, line) => {
        kitchen.setLevel(99);
        await kitchen.carry('rs:pie_shell', filling);
        const before = kitchen.experience;
        expect(await kitchen.use(filling, 'rs:pie_shell')).toEqual([`You fill the pie with ${called}.`]);
        expect(kitchen.held).toEqual([raw]);
        expect(kitchen.experience).toBe(before);
        expect(await kitchen.use(raw, 'range', 8)).toEqual([line]);
        expect(kitchen.held).toEqual([baked]);
        expect(kitchen.experience - before).toBeCloseTo(experience, 5);
    });

    it.each([
        ['rs:redberries', 10, 'a Redberry Pie'],
        ['rs:cooked_meat', 20, 'a Meat Pie'],
        ['rs:cooking_apple', 30, 'an Apple Pie'],
    ])('are not filled with %s below level %i', async (filling, level, pie) => {
        kitchen.setLevel(level - 1);
        await kitchen.carry('rs:pie_shell', filling);
        await kitchen.use('rs:pie_shell', filling);
        expect(await kitchen.box()).toContain(`You need a Cooking level of ${level} to make ${pie}.`);
        expect(kitchen.held).toEqual(['rs:pie_shell', filling]);
        kitchen.setLevel(level);
        await kitchen.carry('rs:pie_shell', filling);
        await kitchen.use('rs:pie_shell', filling);
        expect(kitchen.held).toHaveLength(1);
    });

    it('come out of the dish when burnt', async () => {
        await kitchen.carry('rs:burnt_pie');
        expect(await kitchen.choose('rs:burnt_pie', 'Empty Dish')).toEqual(['You remove the burnt pie from the pie dish.']);
        expect(kitchen.held).toEqual(['rs:pie_dish']);
    });
});
