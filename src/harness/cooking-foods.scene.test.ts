import { Kitchen } from './cooking-kitchen';

/** The foods Cooking gained from 2004 to 2006, on a fire or a range (the OSRS wiki's levels, experience and rolls). */
describe('later foods', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(104);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    // The rabbit's, thin snail's, spider's and nettles' lines are recorded: cap1098, cap1846, cap1858, cap3299
    it.each([
        ['rs:raw_rabbit', 'rs:cooked_rabbit', 30, 'You cook the rabbit.'],
        ['rs:thin_snail', 'rs:thin_snail_meat', 70, 'You cook the thin snail.'],
        ['rs:lean_snail', 'rs:lean_snail_meat', 80, 'You cook the lean snail.'],
        ['rs:fat_snail', 'rs:fat_snail_meat', 95, 'You cook the fat snail.'],
        ['rs:raw_slimy_eel', 'rs:cooked_slimy_eel', 95, 'You successfully cook a slimy eel.'],
        ['rs:raw_cave_eel', 'rs:cave_eel', 115, 'You successfully cook a cave eel.'],
        ['rs:spider_on_stick', 'rs:spider_on_stick:6297', 80, 'You cook a spider.'],
        ['rs:spider_on_shaft', 'rs:spider_on_shaft:6299', 80, 'You cook a spider.'],
        ['rs:raw_fishcake', 'rs:fish_cake', 100, 'You successfully cook a fishcake.'],
        ['rs:crab_meat', 'rs:cooked_crab_meat', 100, 'You successfully cook some crab meat.'],
        ['rs:nettle_water', 'rs:nettle_tea', 52, 'You boil the water and make nettle tea.'],
    ])('cooks %s', async (raw, cooked, experience, line) => {
        for (const source of ['fire', 'range']) {
            await kitchen.carry(raw);
            const before = kitchen.experience;
            expect(await kitchen.use(raw, source, 6)).toEqual([line]);
            expect(kitchen.held).toEqual([cooked]);
            expect(kitchen.experience - before).toBeCloseTo(experience, 5);
        }
    });

    it('burns a rabbit to burnt meat, and boils nettle-water over', async () => {
        const burn = async (raw: string, cooked: string, level: number): Promise<[string[], string]> => {
            for (let tries = 0; tries < 30; tries++) {
                kitchen.setLevel(level);
                await kitchen.carry(raw);
                const said = await kitchen.use(raw, 'fire', 6);
                if (kitchen.held[0] !== cooked) {
                    return [said, kitchen.held[0]];
                }
            }
            throw new Error(`${raw} never burnt`);
        };
        expect(await burn('rs:raw_rabbit', 'rs:cooked_rabbit', 5)).toEqual([['You accidentally burn the rabbit.'], 'rs:burnt_meat']);
        expect(await burn('rs:nettle_water', 'rs:nettle_tea', 20)).toEqual([[], 'rs:bowl']);
    }, 120_000);

    it('takes one arrow shaft of many for a spider, and puts nettles in water', async () => {
        await kitchen.carry('rs:arrow_shaft', 'rs:arrow_shaft', 'rs:arrow_shaft', 'rs:spider_carcass');
        await kitchen.use('rs:arrow_shaft', 'rs:spider_carcass');
        expect([...kitchen.held].sort()).toEqual(['rs:arrow_shaft', 'rs:spider_on_shaft']);
        expect(kitchen.cook.inventory.amount('rs:arrow_shaft')).toBe(2);
        await kitchen.carry('rs:nettles', 'rs:bowl_of_water');
        expect(await kitchen.use('rs:nettles', 'rs:bowl_of_water')).toEqual(['You place the nettles into the bowl of water.']);
        expect(kitchen.held).toEqual(['rs:nettle_water']);
    });

    it.each([
        ['mud', 29, 128, ['rs:compost', 'rs:bucket_of_water', 'rs:clay'], 'rs:mud_pie'],
        ['garden', 34, 138, ['rs:tomato', 'rs:onion', 'rs:cabbage'], 'rs:garden_pie:0'],
        ['fish', 47, 164, ['rs:trout', 'rs:cod', 'rs:potato'], 'rs:fish_pie:0'],
        ['admiral', 70, 210, ['rs:salmon', 'rs:tuna', 'rs:potato'], 'rs:admiral_pie:0'],
        ['wild', 85, 240, ['rs:raw_bear_meat', 'rs:raw_chompy', 'rs:raw_rabbit'], 'rs:wild_pie:0'],
        ['summer', 95, 260, ['rs:strawberry', 'rs:watermelon', 'rs:cooking_apple'], 'rs:summer_pie:0'],
    ])('makes a %s pie from its shell at level %i', async (name, level, experience, filling, baked) => {
        kitchen.setLevel(level - 1);
        await kitchen.carry('rs:pie_shell', filling[0]);
        await kitchen.use(filling[0], 'rs:pie_shell');
        expect((await kitchen.box()).join(' ')).toMatch(new RegExp(`^You need a Cooking level of ${level} to make an? ${name} pie\\.`, 'i'));
        kitchen.setLevel(level);
        await kitchen.carry('rs:pie_shell', ...filling);
        const pie = () => kitchen.held.find(key => key === 'rs:pie_shell' || key.includes(`${name}_pie`))!;
        for (const item of filling) {
            await kitchen.use(item, pie());
        }
        expect(pie()).toBe(`rs:raw_${name}_pie`);
        expect(kitchen.held.filter(key => key === 'rs:bucket')).toHaveLength(name === 'mud' ? 2 : 0);
        // Some never stop burning: until one comes out
        for (let tries = 0; tries < 20 && pie() !== baked; tries++) {
            kitchen.setLevel(99);
            await kitchen.carry(`rs:raw_${name}_pie`);
            const before = kitchen.experience;
            const said = await kitchen.use(`rs:raw_${name}_pie`, 'range', 6);
            if (kitchen.held[0] === baked) {
                expect(said).toEqual([`You successfully bake ${name === 'admiral' ? 'an' : 'a'} ${name} pie.`]);
                expect(kitchen.experience - before).toBeCloseTo(experience, 5);
                return;
            }
            expect(kitchen.held).toEqual(['rs:burnt_pie']);
        }
        throw new Error('It never came out');
    });
});
