import { Kitchen } from './cooking-kitchen';

/** A cake from its tin to the oven, and chocolate on it (2004scape's cakes.rs2; the wiki's 30 experience for the chocolate). */
describe('cake', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(94);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    it.each(['rs:egg', 'rs:pot_of_flour', 'rs:bucket_of_milk'])('is mixed by using %s on the tin', async used => {
        await kitchen.carry('rs:cake_tin', 'rs:egg', 'rs:pot_of_flour', 'rs:bucket_of_milk');
        expect(await kitchen.use(used, 'rs:cake_tin')).toEqual(['You mix the milk, flour, and egg together to make a raw cake mix.']);
        expect(kitchen.held).toEqual(['rs:pot', 'rs:uncooked_cake', 'rs:bucket']);
    });

    it.each([
        [['rs:egg'], 'You also need flour and milk to make a cake.'],
        [['rs:pot_of_flour', 'rs:bucket_of_milk'], 'You also need egg to make a cake.'],
        [['rs:bucket_of_milk', 'rs:egg'], 'You also need flour to make a cake.'],
    ])('with only %j says what is missing', async (carried, line) => {
        await kitchen.carry('rs:cake_tin', ...carried);
        await kitchen.use(carried[0], 'rs:cake_tin');
        expect(await kitchen.box()).toContain(line);
        expect(kitchen.held).toEqual(['rs:cake_tin', ...carried]);
    });

    it('comes out of the oven, and the tin with it', async () => {
        await kitchen.carry('rs:uncooked_cake');
        expect(await kitchen.use('rs:uncooked_cake', 'range', 8)).toEqual(['You remove the cake from the oven.']);
        expect([...kitchen.held].sort()).toEqual(['rs:cake:0', 'rs:cake_tin']);
    });

    it.each(['rs:chocolate_bar', 'rs:chocolate_dust'])('takes %s from level 50', async chocolate => {
        await kitchen.carry('rs:cake:0', chocolate);
        kitchen.setLevel(49);
        await kitchen.use(chocolate, 'rs:cake:0');
        expect(await kitchen.box()).toContain('You need a Cooking level of 50 to make a chocolate cake.');
        await kitchen.carry('rs:cake:0', chocolate);
        kitchen.setLevel(50);
        const before = kitchen.experience;
        expect(await kitchen.use(chocolate, 'rs:cake:0')).toContain('You make a chocolate cake.');
        expect(kitchen.held).toEqual(['rs:chocolate_cake:0']);
        expect(kitchen.experience - before).toBeCloseTo(30, 5);
    });

    it('leaves chocolate to spare for a drink: ground with a knife, mixed into milk from level 4, and cured with snape grass', async () => {
        await kitchen.carry('rs:chocolate_bar', 'rs:knife', 'rs:bucket_of_milk', 'rs:snape_grass');
        expect(await kitchen.use('rs:knife', 'rs:chocolate_bar')).toEqual(['You grind the chocolate to dust.']);
        expect([...kitchen.held].sort()).toEqual(['rs:bucket_of_milk', 'rs:chocolate_dust', 'rs:knife', 'rs:snape_grass']);
        kitchen.setLevel(3);
        await kitchen.use('rs:chocolate_dust', 'rs:bucket_of_milk');
        expect(await kitchen.box()).toContain('You need a Cooking level of 4 to make chocolatey milk.');
        kitchen.setLevel(4);
        const before = kitchen.experience;
        await kitchen.use('rs:chocolate_dust', 'rs:bucket_of_milk');
        expect(await kitchen.box()).toContain('You mix the chocolate into the bucket.');
        expect([...kitchen.held].sort()).toEqual(['rs:chocolatey_milk', 'rs:knife', 'rs:snape_grass']);
        await kitchen.use('rs:snape_grass', 'rs:chocolatey_milk');
        expect(await kitchen.box()).toContain('You mix the snape grass into the bucket.');
        expect([...kitchen.held].sort()).toEqual(['rs:hangover_cure', 'rs:knife']);
        expect(kitchen.experience).toBe(before);
    });
});
