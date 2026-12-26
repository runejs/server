import { gameId } from '@engine/config/item-keys';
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
});
