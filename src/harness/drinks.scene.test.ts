import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const DRINKING = 829;
const LIQUID = 2401;

/** Drinks as a player drinks them: the lines, the stats, the glass left and the food's clock (drinks.json). */
describe('drinks', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.map(item => item?.itemId ?? null);
    const level = (skill: 'attack' | 'strength' | 'mining' | 'hitpoints') => self().skills.getLevel(skill);
    const chat = async () => (await player.look(0)).chat.map(line => line.text);

    /** Seventy in what a drink changes, sixty hitpoints left, and the pack as given. */
    const ready = async (...items: (string | null)[]) => {
        for (const skill of ['attack', 'strength', 'defence', 'mining', 'smithing', 'hitpoints'] as const) {
            self().skills.setLevel(skill, 70);
        }
        self().skills.hitpoints.level = 60;
        self().inventory.clear();
        items.forEach((item, slot) => item && self().inventory.set(slot, { itemId: gameId(item), amount: 1 }));
        // The last drink's three ticks
        await player.openTab(3);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 112 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 70, strength: 70, defence: 70, mining: 70, smithing: 70, hitpoints: 70 },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('drinks a beer: Strength up, Attack down, a hitpoint back, and the glass left', async () => {
        await ready('rs:beer');
        const animation = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await player.click('item:0', 'Drink');
            await time.advance(2);
            expect(animation).toHaveBeenCalledWith(DRINKING);
            expect(sound.mock.calls.map(([id]) => id)).toContain(LIQUID);
        } finally {
            animation.mockRestore();
            sound.mockRestore();
        }
        // 1 and 2% of 70 up, 1 and 6% down
        expect([level('strength'), level('attack'), level('hitpoints')]).toEqual([72, 65, 61]);
        expect(held()[0]).toBe(gameId('rs:beer_glass'));
        expect(await chat()).toEqual(
            expect.arrayContaining(['You drink the beer. You feel slightly reinvigorated...', '...and slightly dizzy too.']),
        );
    });

    it('drinks a dwarven stout for Mining, and tea with a word of praise', async () => {
        await ready('rs:dwarven_stout');
        await player.click('item:0', 'Drink');
        await time.advance(2);
        expect(level('mining')).toBe(71);
        expect(await chat()).toContain('You drink the Dwarven Stout. It tastes foul.');

        await ready('rs:cup_of_tea:1978');
        const said = jest.spyOn(self(), 'forceChat');
        try {
            await player.click('item:0', 'Drink');
            await time.advance(2);
            expect(said).toHaveBeenCalledWith('Aaah, nothing like a nice cuppa tea!');
        } finally {
            said.mockRestore();
        }
        expect(level('hitpoints')).toBe(63);
    });

    it('drinks wine, and says it heals only when it does', async () => {
        await ready('rs:wine', 'rs:wine');
        await player.click('item:0', 'Drink');
        await time.advance(2);
        expect(level('hitpoints')).toBe(70);
        expect(await chat()).toContain('It makes you feel a bit dizzy, but it heals some health.');
        await time.advance(2);
        await player.click('item:1', 'Drink');
        await time.advance(2);
        expect(held().slice(0, 2)).toEqual([gameId('rs:jug'), gameId('rs:jug')]);
        expect(await chat()).toContain('It makes you feel a bit dizzy.');
    });

    it("puts a cocktail's glass in the first free slot", async () => {
        await ready(null, 'rs:blurberry_special');
        await player.click('item:1', 'Drink');
        await time.advance(2);
        expect(held().slice(0, 2)).toEqual([gameId('rs:cocktail_glass'), null]);
        expect(await chat()).toContain('although you feel slightly dizzy.');
    });

    it('waits three ticks between drinks, as between bites', async () => {
        await ready('rs:beer', 'rs:beer');
        await player.click('item:0', 'Drink');
        await time.advance(1);
        await player.click('item:1', 'Drink');
        await time.advance(1);
        expect(held().slice(0, 2)).toEqual([gameId('rs:beer_glass'), gameId('rs:beer')]);
        await time.advance(2);
        await player.click('item:1', 'Drink');
        await time.advance(1);
        expect(held()[1]).toBe(gameId('rs:beer_glass'));
    });

    it('drinks nettle tea for hitpoints and breath, and will not touch blamish oil', async () => {
        await ready('rs:nettle_tea', 'rs:blamish_oil');
        self().setRunEnergy(2000);
        await player.click('item:0', 'Drink');
        await time.advance(1);
        expect(level('hitpoints')).toBe(63);
        expect(self().runEnergy).toBeGreaterThanOrEqual(2500);
        expect(held()[0]).toBe(gameId('rs:bowl'));
        await time.advance(3);
        await player.click('item:1', 'Drink');
        await time.advance(2);
        const said = ((await player.interfaces()).widgets.chatbox ?? []).map(widget => widget.text);
        expect(said).toContain("You know... I'd really rather not.");
        expect(held()[1]).toBe(gameId('rs:blamish_oil'));
        self().interfaceState.closeAllSlots();
    });

    it('chugs a keg, and sees the world swing for a minute', async () => {
        await ready('rs:keg_of_beer:3801');
        const shake = jest.spyOn(self().outgoingPackets, 'shakeCamera');
        try {
            await player.click('item:0', 'Drink');
            await time.advance(2);
            // 2 and 10% of 70 up, 5 and 50% down
            expect([level('strength'), level('attack'), level('hitpoints')]).toEqual([79, 30, 70]);
            expect(held()[0]).toBeNull();
            expect(await chat()).toEqual(
                expect.arrayContaining(['You chug the keg. You feel reinvigorated...', '...but extremely drunk, too.']),
            );
            expect(shake.mock.calls).toEqual([[3, 0, 20, 2]]);
            await time.advance(100);
            expect(shake.mock.calls).toEqual([
                [3, 0, 20, 2],
                [3, 0, 0, 0],
            ]);
        } finally {
            shake.mockRestore();
        }
    });
});
