import { Kitchen } from './cooking-kitchen';

/**
 * Flour and water make dough: which is asked, the pot and what held the water are kept, and the line is OSRS's as
 * recordings cap75 (pastry), cap1718 (bread) and cap1858 (pizza) have it. The question and the choices are 2004scape's.
 */
describe('dough', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(91, 1);
    }, 240_000);
    afterAll(() => kitchen.close());

    it('asks which, in these words', async () => {
        await kitchen.carry('rs:pot_of_flour', 'rs:bucket_of_water');
        await kitchen.use('rs:pot_of_flour', 'rs:bucket_of_water');
        expect(await kitchen.box()).toEqual([
            'What sort of dough do you wish to make?',
            'Bread dough.',
            'Pastry dough.',
            'Pizza dough.',
            'Pitta dough.',
        ]);
        expect(kitchen.held).toEqual(['rs:pot_of_flour', 'rs:bucket_of_water']);
    });

    it.each([
        ['Bread dough.', 'rs:bucket_of_water', 'rs:bucket', 'rs:bread_dough', 'You mix the water and flour to make some bread dough.'],
        ['Pastry dough.', 'rs:jug_of_water', 'rs:jug', 'rs:pastry_dough', 'You mix the water and flour to make some pastry dough.'],
        ['Pizza dough.', 'rs:bowl_of_water', 'rs:bowl', 'rs:pizza_base', 'You mix the water and flour to make a pizza base.'],
        ['Pitta dough.', 'rs:waterskin_3', 'rs:waterskin_2', 'rs:pitta_dough', 'You mix the water and flour to make some pitta dough.'],
    ])('makes %s from %s, and keeps the pot and the %s', async (choice, water, emptied, made, line) => {
        // The water used on the flour, where the first test had it the other way round
        await kitchen.carry('rs:pot_of_flour', water);
        await kitchen.use(water, 'rs:pot_of_flour');
        expect(await kitchen.click(choice)).toEqual([line]);
        expect([...kitchen.held].sort()).toEqual(['rs:pot', emptied, made].sort());
    });

    it('needs room for a third thing, and says so', async () => {
        await kitchen.carry('rs:pot_of_flour', 'rs:jug_of_water', ...Array(26).fill('rs:bucket'));
        expect(await kitchen.use('rs:pot_of_flour', 'rs:jug_of_water')).toEqual(['You dont have enough inventory space to make any dough.']);
        expect(kitchen.held).toHaveLength(28);
        expect(kitchen.held).toContain('rs:pot_of_flour');
    });
});
