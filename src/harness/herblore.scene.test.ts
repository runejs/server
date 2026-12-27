import { gameId } from '@engine/config/item-keys';
import { curePoison, poison, poisonOf } from '@plugins/combat/core/poison';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * Herblore as a player does it: a herb identified, put into a vial of water, an eye of newt added, a horn ground,
 * two part-drunk potions combined and a vial emptied.
 */
describe('herblore', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (id: number) => self().inventory.items.filter(item => item?.itemId === id).length;
    const id = (key: string) => gameId(key);
    const xp = () => self().skills.herblore.exp;

    const give = (...ids: number[]) => {
        self().inventory.clear();
        for (const each of ids) {
            self().giveItem(each);
        }
    };

    const useOn = async (used: number, on: number) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(used)}`, 'Use');
        await time.advance(1);
        const slots = self()
            .inventory.findAll(on)
            .filter(slot => slot !== self().inventory.findIndex(used));
        const target = `item:${slots[0] ?? self().inventory.findIndex(on)}`;
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 58 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { herblore: 10 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('identifies a herb as a guam leaf', async () => {
        give(id('rs:grimy_guam'));
        const before = xp();
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(id('rs:grimy_guam'))}`, 'Identify');
        await time.advance(2);
        expect(count(id('rs:guam_leaf'))).toBe(1);
        expect(xp() - before).toBeCloseTo(2.5);
        expect((await player.look(1)).chat.map(line => line.text)).toContain('This herb is a Guam Leaf.');
    });

    it('makes an attack potion: guam in water, then an eye of newt', async () => {
        give(id('rs:guam_leaf'), id('rs:vial:water'), id('rs:eye_of_newt'));
        const before = xp();
        await useOn(id('rs:guam_leaf'), id('rs:vial:water'));
        expect(count(id('rs:unfinished_potion'))).toBe(1);
        await useOn(id('rs:eye_of_newt'), id('rs:unfinished_potion'));
        // Three doses, as a fresh potion comes
        expect(count(121)).toBe(1);
        expect(xp() - before).toBeCloseTo(25);
    });

    it('grinds a unicorn horn to dust', async () => {
        give(id('rs:pestle_and_mortar'), id('rs:unicorn_horn'));
        await useOn(id('rs:pestle_and_mortar'), id('rs:unicorn_horn'));
        expect(count(id('rs:unicorn_horn_dust'))).toBe(1);
    });

    it('makes a combat potion of ground goat horn, in the recorded words (OSRS cap1757 t20785 to t20788)', async () => {
        const { herblore } = self().skills;
        const { level, exp } = herblore;
        Object.assign(herblore, { level: 36, exp: self().skills.getExpForLevel(36) });
        const before = xp();
        try {
            give(id('rs:pestle_and_mortar'), id('rs:desert_goat_horn'), id('rs:harralander'), id('rs:vial:water'));
            await useOn(id('rs:pestle_and_mortar'), id('rs:desert_goat_horn'));
            await useOn(id('rs:harralander'), id('rs:vial:water'));
            await useOn(id('rs:goat_horn_dust'), id('rs:unfinished_potion:97'));
            expect(count(id('rs:combat_potion_3'))).toBe(1);
            expect(xp() - before).toBeCloseTo(84);
            expect((await player.look(1)).chat.map(line => line.text)).toEqual(
                expect.arrayContaining(["You grind the goat's horn into dust.", 'You mix the ground desert goat horn into your potion.']),
            );
        } finally {
            Object.assign(herblore, { level, exp });
        }
    });

    it('combines two part-drunk attack potions, and empties a vial', async () => {
        // Two doses (123) and one dose (125): three doses and an empty vial
        give(123, 125);
        await useOn(125, 123);
        expect(count(121)).toBe(1);
        expect(count(id('rs:vial'))).toBe(1);
        await player.click(`item:${self().inventory.findIndex(121)}`, 'Empty');
        await time.advance(2);
        expect(count(id('rs:vial'))).toBe(2);
    });

    it("grinds a chocolate bar and a bird's nest, and mixes a Saradomin brew from the nest", async () => {
        give(
            gameId('rs:pestle_and_mortar'),
            gameId('rs:chocolate_bar'),
            gameId('rs:birds_nest_empty'),
            gameId('rs:unfinished_potion:3002'),
        );
        trainedTo(self(), 'herblore', 81);
        await useOn(gameId('rs:pestle_and_mortar'), gameId('rs:chocolate_bar'));
        expect(count(gameId('rs:chocolate_dust'))).toBe(1);
        await useOn(gameId('rs:pestle_and_mortar'), gameId('rs:birds_nest_empty'));
        expect(count(gameId('rs:crushed_nest'))).toBe(1);
        const before = self().skills.herblore.exp;
        await useOn(gameId('rs:crushed_nest'), gameId('rs:unfinished_potion:3002'));
        expect(count(gameId('rs:saradomin_brew_3'))).toBe(1);
        expect((await player.look(1)).chat.map(line => line.text)).toContain('You mix the crushed bird nest into your potion.');
        expect(self().skills.herblore.exp - before).toBeCloseTo(180);
    });

    /** What the chat has said so far, by which a line is told that is said anew. */
    const chat = async (): Promise<string[]> => (await player.look(1)).chat.map(({ text }) => text);

    it('has a coconut opened with a hammer and its milk put into a vial, which leaves the shell', async () => {
        give(id('rs:hammer'), id('rs:coconut'), id('rs:vial'));
        await useOn(id('rs:hammer'), id('rs:coconut'));
        expect([count(id('rs:coconut')), count(id('rs:coconut:5976')), count(id('rs:hammer'))]).toEqual([0, 1, 1]);
        await useOn(id('rs:coconut:5976'), id('rs:vial'));
        expect([count(id('rs:coconut_milk')), count(id('rs:coconut_shell')), count(id('rs:vial'))]).toEqual([1, 1, 0]);
    });

    it.each([
        ['rs:toadflax', 'rs:unfinished_potion:5942', 'rs:yew_roots', 'rs:antidote_plus_4', 68, 155],
        ['rs:irit_leaf', 'rs:unfinished_potion:5951', 'rs:magic_roots', 'rs:antidote_plus_plus_4', 79, 177.5],
        ['rs:cactus_spine', 'rs:unfinished_potion:5936', 'rs:red_spiders_eggs', 'rs:weapon_poison_plus', 73, 165],
        ['rs:nightshade', 'rs:unfinished_potion:5939', 'rs:poisonivy_berries', 'rs:weapon_poison_plus_plus', 82, 190],
    ])(
        'makes of coconut milk, %s and what goes with it, at the level for it,',
        async (herb, unfinished, roots, potion, level, experience) => {
            give(id('rs:coconut_milk'), id(herb), id(roots));
            trainedTo(self(), 'herblore', level - 1);
            await useOn(id(herb), id('rs:coconut_milk'));
            expect([count(id(herb)), count(id(unfinished))]).toEqual([1, 0]);
            trainedTo(self(), 'herblore', level);
            await useOn(id(herb), id('rs:coconut_milk'));
            expect(count(id(unfinished))).toBe(1);
            const before = xp();
            await useOn(id(roots), id(unfinished));
            expect([count(id(potion)), count(id(roots)), count(id(unfinished))]).toEqual([1, 0, 0]);
            expect(xp() - before).toBeCloseTo(experience);
        },
    );

    it.each([
        ['rs:antidote_plus', 30],
        ['rs:antidote_plus_plus', 40],
    ])('has %s cure poison and keep it off for %d turns of eighteen seconds', async (potion, turns) => {
        give(id(`${potion}_3`), id(`${potion}_2`));
        curePoison(self());
        poison(self(), 30);
        expect(poisonOf(self())).toBeGreaterThan(0);
        // Three doses and two: four, and one left over
        await useOn(id(`${potion}_2`), id(`${potion}_3`));
        expect([count(id(`${potion}_4`)), count(id(`${potion}_1`))]).toEqual([1, 1]);
        const said = (await chat()).filter(line => line === 'You drink some of your antipoison potion.').length;
        await player.click(`item:${self().inventory.findIndex(id(`${potion}_4`))}`, 'Drink');
        await time.advance(3);
        expect(poisonOf(self())).toBe(-turns);
        expect((await chat()).filter(line => line === 'You drink some of your antipoison potion.')).toHaveLength(said + 1);
        expect(count(id(`${potion}_3`))).toBe(1);
        // Nothing poisons them now
        poison(self(), 30);
        expect(poisonOf(self())).toBe(-turns);
        await player.click(`item:${self().inventory.findIndex(id(`${potion}_1`))}`, 'Empty');
        await time.advance(2);
        expect(count(id('rs:vial'))).toBe(1);
    });
});
