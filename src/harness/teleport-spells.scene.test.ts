import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The standard spellbook's teleports as Lost City 377's teleport.rs2 and magic.rs2 check them: the Magic level, each
 * rune by name, a staff paying its element, a quest's lock; and the home teleport's half-hour recharge.
 */
const SPELLBOOK = 192;
const VARROCK = 12;
const ARDOUGNE = 388;
const HOME = 591;
const START = { x: 3222, y: 3218 };

describe('teleport spells', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);
    const held = (key: string) => self().inventory.amount(gameId(key));

    const give = (runes: Record<string, number>) => {
        self().inventory.clear();
        for (const [key, amount] of Object.entries(runes)) {
            self().giveItem({ itemId: gameId(key), amount });
        }
    };

    const cast = async (button: number, ticks = 6) => {
        self().teleport(new Position(START.x, START.y, 0));
        await time.advance(2);
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | button}`);
        await time.advance(ticks);
    };

    const stillHere = () => self().position.x === START.x && self().position.y === START.y;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ at: START, skills: { magic: 20 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('refuses a spell above the Magic level, taking nothing', async () => {
        give({ 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 });
        await cast(VARROCK);
        expect(await chat()).toContain('Your Magic level is not high enough for this spell.');
        expect(stillHere()).toBe(true);
        expect(held('rs:law_rune')).toBe(1);
    });

    it('names the first rune missing', async () => {
        self().skills.setLevel('magic', 99);
        give({ 'rs:law_rune': 1, 'rs:air_rune': 3 });
        await cast(VARROCK);
        expect(await chat()).toContain('You do not have enough Fire Runes to cast this spell.');
        expect(stillHere()).toBe(true);
    });

    it('lets a fire battlestaff pay the fire', async () => {
        give({ 'rs:law_rune': 1, 'rs:air_rune': 3 });
        self().equipment.set(3, { itemId: gameId('rs:fire_battlestaff'), amount: 1 });
        await cast(VARROCK);
        self().equipment.remove(3);
        expect(self().position.y).toBeGreaterThan(3400);
        expect(held('rs:law_rune')).toBe(0);
    });

    it('keeps Ardougne locked until Plague City is done', async () => {
        give({ 'rs:law_rune': 2, 'rs:water_rune': 2 });
        await cast(ARDOUGNE);
        expect(await chat()).toContain('You must have completed Plague City to use this spell.');
        expect(stillHere()).toBe(true);
        expect(held('rs:law_rune')).toBe(2);
    });

    it.each([
        ['Watchtower', 389, 'You must have completed Watch Tower to use this spell.'],
        ['Trollheim', 492, "You must have completed Eadgar's Ruse to use this spell."],
        ['Ape Atoll', 569, 'You must have completed Recipe for Disaster to use this spell.'],
    ])('keeps %s locked until its quest is done, there being no way back from it on foot', async (_, button, refusal) => {
        give({ 'rs:law_rune': 2, 'rs:water_rune': 2, 'rs:fire_rune': 2, 'rs:earth_rune': 2, 'rs:banana': 1 });
        await cast(button);
        expect(await chat()).toContain(refusal);
        expect(stillHere()).toBe(true);
        expect(held('rs:law_rune')).toBe(2);
    });

    it('recharges the home teleport for half an hour', async () => {
        await cast(HOME, 30);
        expect(self().position.x).toBeLessThan(START.x);
        await cast(HOME, 3);
        expect(await chat()).toContain('You need to wait another 30 minutes to cast the spell');
        expect(stillHere()).toBe(true);
    });
});
