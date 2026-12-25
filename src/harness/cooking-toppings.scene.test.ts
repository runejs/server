import { Kitchen } from './cooking-kitchen';

const BUTTERED = 'rs:baked_potato_with_butter';

/**
 * The bowls that go on a buttered potato, each from what it is made of (30 January 2006; the OSRS wiki's levels, experience
 * and rolls).
 */
describe('potato toppings', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(103);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    /** Uses one on the other, or on the range, for this much experience, and gives what was said. */
    const step = async (item: string, on: string, experience = 0): Promise<string[]> => {
        const before = kitchen.experience;
        const said = await kitchen.use(item, on, on === 'range' ? 6 : 2);
        expect(kitchen.experience - before).toBeCloseTo(experience, 5);
        return said;
    };

    it('egg and tomato, from an egg', async () => {
        await kitchen.carry('rs:bowl', 'rs:egg', 'rs:tomato', BUTTERED);
        await step('rs:egg', 'rs:bowl');
        expect(await step('rs:uncooked_egg', 'range', 50)).toEqual(['You successfully cook a scrambled egg.']);
        await step('rs:tomato', 'rs:scrambled_egg');
        await step('rs:scrambled_egg_and_tomato', BUTTERED, 50);
        expect([...kitchen.held].sort()).toEqual(['rs:baked_potato_with_egg_and_tomato', 'rs:bowl']);
    });

    it('mushroom and onion, from both', async () => {
        await kitchen.carry('rs:knife', 'rs:bowl', 'rs:bowl', 'rs:onion', 'rs:mushroom', BUTTERED);
        await step('rs:onion', 'rs:bowl');
        expect(await step('rs:mushroom', 'rs:bowl')).toEqual(['You cut the mushroom into the bowl.']);
        expect(await step('rs:chopped_onion', 'range', 60)).toEqual(['You successfully cook some fried onions.']);
        expect(await step('rs:sliced_mushrooms', 'range', 60)).toEqual(['You successfully cook some fried mushrooms.']);
        await step('rs:fried_mushroom', 'rs:fried_onion');
        await step('rs:fried_mushroom_and_onion', BUTTERED, 55);
        expect([...kitchen.held].sort()).toEqual(['rs:baked_potato_with_mushroom_and_onion', 'rs:bowl', 'rs:bowl', 'rs:knife']);
    });

    it('chilli con carne, from garlic and meat', async () => {
        await kitchen.carry('rs:knife', 'rs:bowl', 'rs:garlic', 'rs:gnome_spice', 'rs:cooked_meat', BUTTERED);
        await step('rs:garlic', 'rs:bowl');
        await step('rs:gnome_spice', 'rs:chopped_garlic', 25);
        await step('rs:cooked_meat', 'rs:spicy_sauce');
        await step('rs:chilli_con_carne', BUTTERED, 15);
        expect([...kitchen.held].sort()).toEqual(['rs:bowl', 'rs:chilli_potato', 'rs:knife']);
    });

    it.each([
        ['tuna on a bowl of sweetcorn', ['rs:sweetcorn', 'rs:tuna'], ['rs:knife', 'rs:tuna_and_sweetcorn']],
        ['a bowl of tuna on a bowl of sweetcorn', ['rs:sweetcorn', 'rs:chopped_tuna'], ['rs:bowl', 'rs:knife', 'rs:tuna_and_sweetcorn']],
        ['sweetcorn on a bowl of tuna', ['rs:chopped_tuna', 'rs:cooked_sweetcorn'], ['rs:knife', 'rs:tuna_and_sweetcorn']],
    ])('tuna and corn, by %s', async (_, [on, item], made) => {
        await kitchen.carry('rs:knife', on, item);
        await step(item, on);
        expect([...kitchen.held].sort()).toEqual(made);
        await kitchen.carry('rs:tuna_and_sweetcorn', BUTTERED);
        await step('rs:tuna_and_sweetcorn', BUTTERED, 10);
        expect([...kitchen.held].sort()).toEqual(['rs:baked_potato_with_tuna_and_sweetcorn', 'rs:bowl']);
    });

    it('sweetcorn is cooked first, and put in a bowl', async () => {
        await kitchen.carry('rs:bowl', 'rs:sweetcorn:5986');
        await step('rs:sweetcorn:5986', 'range', 104);
        expect(kitchen.held).toEqual(['rs:bowl', 'rs:cooked_sweetcorn']);
        await step('rs:cooked_sweetcorn', 'rs:bowl');
        expect(kitchen.held).toEqual(['rs:sweetcorn']);
    });

    it('meat is minced with a knife; without one, stew wants water', async () => {
        await kitchen.carry('rs:bowl', 'rs:cooked_meat');
        expect(await step('rs:cooked_meat', 'rs:bowl')).toEqual(['I need some water before I can start making stew.']);
        await kitchen.carry('rs:bowl', 'rs:cooked_meat', 'rs:knife', 'rs:spicy_sauce');
        expect(await step('rs:cooked_meat', 'rs:bowl')).toEqual(['You cut the meat into the bowl.']);
        await step('rs:minced_meat', 'rs:spicy_sauce');
        expect([...kitchen.held].sort()).toEqual(['rs:bowl', 'rs:chilli_con_carne', 'rs:knife']);
    });

    it.each([
        ['rs:chilli_con_carne', 41, 'a Chilli potato'],
        ['rs:scrambled_egg_and_tomato', 51, 'an Egg potato'],
        ['rs:fried_mushroom_and_onion', 64, 'a Mushroom potato'],
        ['rs:tuna_and_sweetcorn', 68, 'a Tuna potato'],
    ])('%s goes on from level %i', async (topping, level, called) => {
        kitchen.setLevel(level - 1);
        await kitchen.carry(topping, BUTTERED);
        await kitchen.use(topping, BUTTERED);
        expect(await kitchen.box()).toContain(`You need a Cooking level of ${level} to make ${called}.`);
        expect(kitchen.held).toEqual([topping, BUTTERED]);
        kitchen.setLevel(level);
        await kitchen.carry(topping, BUTTERED);
        await kitchen.use(topping, BUTTERED);
        expect(kitchen.held).toHaveLength(2);
        expect(kitchen.held).toContain('rs:bowl');
    });

    it.each(['egg', 'onion', 'mushroom'])('a burnt %s is emptied out', async burnt => {
        await kitchen.carry(`rs:burnt_${burnt}`);
        expect(await kitchen.choose(`rs:burnt_${burnt}`, 'Empty')).toEqual([`You empty the burnt ${burnt} from the bowl.`]);
        expect(kitchen.held).toEqual(['rs:bowl']);
    });
});
