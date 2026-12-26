import { findItem } from '@engine/config/config-handler';
import { Kitchen } from './cooking-kitchen';

/** "What would you like to make?", with two items: Make 1 of each. */
const MAKE_ONE_OF_TWO = 303;
const FIRST = 7;
const SECOND = 11;

/**
 * Monkfish, karambwan and sinew, all of them in the game by October 2006, and what each fish burns to. The sinew's and the
 * karambwan's lines and experience are recorded (OSRS cap89 at 1066, cap75 at 4308); the levels and rolls are the wiki's.
 */
describe("members' cooking", () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(98);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    const pick = (child: number) => kitchen.player.click(`widget:${(MAKE_ONE_OF_TWO << 16) | child}`, 'Make 1');

    it.each(['fire', 'range'])('cooks a monkfish on a %s', async source => {
        await kitchen.carry('rs:raw_monkfish');
        const before = kitchen.experience;
        expect(await kitchen.use('rs:raw_monkfish', source, 6)).toEqual(['You successfully cook a monkfish.']);
        expect(kitchen.held).toEqual(['rs:monkfish']);
        expect(kitchen.experience - before).toBeCloseTo(150, 5);
    });

    it('needs level 62 for a monkfish', async () => {
        kitchen.setLevel(61);
        await kitchen.carry('rs:raw_monkfish');
        await kitchen.use('rs:raw_monkfish', 'fire', 4);
        expect(await kitchen.box()).toContain('You need a Cooking level of 62 to cook a monkfish.');
        expect(kitchen.held).toEqual(['rs:raw_monkfish']);
    });

    it('cooks a karambwan poorly, as Tinsay has not taught it', async () => {
        await kitchen.carry('rs:raw_karambwan');
        const before = kitchen.experience;
        expect(await kitchen.use('rs:raw_karambwan', 'fire', 6)).toEqual(['You cook the karambwan. It looks very dodgy.']);
        expect(kitchen.held).toEqual(['rs:cooked_karambwan:3146']);
        expect(kitchen.experience - before).toBeCloseTo(80, 5);
    });

    it('will not heat a burnt karambwan', async () => {
        await kitchen.carry('rs:burnt_karambwan');
        await kitchen.use('rs:burnt_karambwan', 'fire', 4);
        expect((await kitchen.box()).join(' ')).toContain('There is nothing to be gained from heating a burnt octopus.');
        expect(kitchen.held).toEqual(['rs:burnt_karambwan']);
    });

    describe.each(['rs:raw_beef', 'rs:raw_bear_meat'])('%s on a range', meat => {
        it.each([
            [SECOND, 'rs:sinew', 3, 'You dry a piece of meat and extract the sinew.'],
            [FIRST, 'rs:cooked_meat', 30, expect.stringMatching(/^You cook a piece of /)],
        ])('asks what to make: line %i is %s', async (child, made, experience, line) => {
            await kitchen.carry(meat);
            const before = kitchen.experience;
            await kitchen.use(meat, 'range', 3);
            expect(await kitchen.box()).toEqual(expect.arrayContaining(['What would you like to make?']));
            await pick(child);
            expect(await kitchen.wait(6)).toEqual([line]);
            expect(kitchen.held).toEqual([made]);
            expect(kitchen.experience - before).toBeCloseTo(experience, 5);
        });
    });

    it('cooks beef on a fire without asking', async () => {
        await kitchen.carry('rs:raw_beef');
        expect(await kitchen.use('rs:raw_beef', 'fire', 6)).toEqual(['You cook a piece of beef.']);
        expect(kitchen.held).toEqual(['rs:cooked_meat']);
    });

    it('burns shrimps to a burnt shrimp', async () => {
        // Low enough to burn some, and far enough from the next level that the batch waits under no level's box
        kitchen.setLevel(20);
        await kitchen.carry(...Array(20).fill('rs:raw_shrimp'));
        await kitchen.cookMany('rs:raw_shrimp', 'All');
        const said = await kitchen.wait(84);
        const burnt = kitchen.held.filter(key => key !== 'rs:shrimps');
        expect(burnt.length).toBeGreaterThan(0);
        expect(new Set(burnt)).toEqual(new Set(['rs:burnt_shrimp']));
        expect(said.filter(line => line === 'You accidentally burn the shrimps.')).toHaveLength(burnt.length);
        expect(findItem('rs:burnt_shrimp')!.name).toBe('Burnt shrimp');
    });
});
