import { Kitchen } from './cooking-kitchen';

/**
 * A pizza from its base: tomato, cheese, the range, then a topping (2004scape's pizza.rs2; OSRS recording cap1858 has the
 * tomato, cheese and pineapple lines). Out of order, it says what comes first.
 */
describe('pizza', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(93);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    it('takes tomato, then cheese, and is baked', async () => {
        await kitchen.carry('rs:pizza_base', 'rs:tomato', 'rs:cheese');
        expect(await kitchen.use('rs:tomato', 'rs:pizza_base')).toEqual(['You add the tomato to the pizza.']);
        expect(await kitchen.use('rs:cheese', 'rs:incomplete_pizza')).toEqual(['You add the cheese to the pizza.']);
        expect(kitchen.held).toEqual(['rs:uncooked_pizza']);
        expect(await kitchen.use('rs:uncooked_pizza', 'range', 8)).toEqual(['You successfully bake a pizza.']);
        expect(kitchen.held).toEqual(['rs:plain_pizza:0']);
    });

    it.each([
        ['rs:cooked_meat', 'meat', 'rs:meat_pizza:0', 45, 26, 'a Meat Pizza'],
        ['rs:chicken', 'meat', 'rs:meat_pizza:0', 45, 26, 'a Meat Pizza'],
        ['rs:anchovies', 'anchovies', 'rs:anchovy_pizza:0', 55, 39, 'a Anchovy Pizza'],
        ['rs:pineapple_ring', 'pineapple', 'rs:pineapple_pizza:0', 65, 45, 'a Pineapple Pizza'],
        ['rs:pineapple_chunks', 'pineapple', 'rs:pineapple_pizza:0', 65, 45, 'a Pineapple Pizza'],
    ])('is topped with %s from its level', async (topping, called, topped, level, experience, pizza) => {
        await kitchen.carry('rs:plain_pizza:0', topping);
        kitchen.setLevel(level - 1);
        await kitchen.use(topping, 'rs:plain_pizza:0');
        expect(await kitchen.box()).toContain(`You need a Cooking level of ${level} to make ${pizza}.`);
        await kitchen.carry('rs:plain_pizza:0', topping);
        kitchen.setLevel(level);
        const before = kitchen.experience;
        expect(await kitchen.use(topping, 'rs:plain_pizza:0')).toContain(`You add the ${called} to the pizza.`);
        expect(kitchen.held).toEqual([topped]);
        expect(kitchen.experience - before).toBeCloseTo(experience, 5);
    });

    it.each([
        ['rs:cheese', 'rs:pizza_base', 'I should add the tomato first.'],
        ['rs:anchovies', 'rs:pizza_base', 'I need to add the tomato and cheese first.'],
        ['rs:tomato', 'rs:incomplete_pizza', "I think it's already got enough tomato on."],
        ['rs:cooked_meat', 'rs:uncooked_pizza', 'I need to cook this pizza before I can add meat to it.'],
        ['rs:pineapple_chunks', 'rs:uncooked_pizza', 'I need to cook this pizza before I can add pineapple to it.'],
    ])('does not take %s on %s', async (item, on, line) => {
        await kitchen.carry(item, on);
        expect(await kitchen.use(item, on)).toEqual([line]);
        expect(kitchen.held).toEqual([item, on]);
    });
});
