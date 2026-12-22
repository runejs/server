import { Kitchen } from './cooking-kitchen';

/** Stew in a bowl of water, the potato or the meat first, and spice for a curry (2004scape's stew.rs2). */
describe('stew', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(95);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    it.each([
        ['rs:potato', 'potato', 'rs:incomplete_stew', 'rs:cooked_meat', 'meat'],
        ['rs:potato', 'potato', 'rs:incomplete_stew', 'rs:chicken', 'meat'],
        ['rs:cooked_meat', 'meat', 'rs:incomplete_stew:1999', 'rs:potato', 'potato'],
        ['rs:chicken', 'meat', 'rs:incomplete_stew:1999', 'rs:potato', 'potato'],
    ])('takes %s first', async (first, called, half, second, then) => {
        await kitchen.carry('rs:bowl_of_water', first, second);
        expect(await kitchen.use(first, 'rs:bowl_of_water')).toEqual([`You cut up the ${called} and put it into the bowl.`]);
        expect([...kitchen.held].sort()).toEqual([half, second].sort());
        expect(await kitchen.use(second, half)).toEqual([`You cut up the ${then} and put it into the stew.`]);
        expect(kitchen.held).toEqual(['rs:uncooked_stew']);
    });

    it('is cooked, or spiced for a curry first', async () => {
        await kitchen.carry('rs:uncooked_stew');
        expect(await kitchen.use('rs:uncooked_stew', 'range', 8)).toEqual(['You cook some stew.']);
        expect(kitchen.held).toEqual(['rs:stew']);
        await kitchen.carry('rs:uncooked_stew', 'rs:spice');
        expect(await kitchen.use('rs:spice', 'rs:uncooked_stew')).toEqual(['You add the spice to the stew and make a curry.']);
        expect(kitchen.held).toEqual(['rs:uncooked_curry']);
        expect(await kitchen.use('rs:uncooked_curry', 'range', 8)).toEqual(['You cook some curry.']);
        expect(kitchen.held).toEqual(['rs:curry']);
    });

    it('needs water, and level 25', async () => {
        await kitchen.carry('rs:bowl', 'rs:potato');
        expect(await kitchen.use('rs:potato', 'rs:bowl')).toEqual(['I need some water before I can start making stew.']);
        kitchen.setLevel(24);
        await kitchen.carry('rs:bowl_of_water', 'rs:potato');
        await kitchen.use('rs:potato', 'rs:bowl_of_water');
        expect(await kitchen.box()).toContain('You need a Cooking level of 25 to make a Stew.');
        expect(kitchen.held).toEqual(['rs:bowl_of_water', 'rs:potato']);
    });

    it.each([
        ['rs:burnt_stew', 'You empty the burnt stew from the bowl.'],
        ['rs:burnt_curry', 'You empty the burnt curry from the bowl.'],
    ])('is emptied out as %s', async (burnt, line) => {
        await kitchen.carry(burnt);
        expect(await kitchen.choose(burnt, 'Empty Bowl')).toEqual([line]);
        expect(kitchen.held).toEqual(['rs:bowl']);
    });
});
