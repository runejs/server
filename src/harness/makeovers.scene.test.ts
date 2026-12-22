import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Falador's Hairdresser and the Make-over mage: what they ask, their screens, and what comes of it. */
describe('makeovers', () => {
    const MANS_HAIR = 204;
    const WOMANS_HAIR = 203;
    const SHAVE = 199;
    const MAKE_OVER = 205;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let hairdresser: Npc;
    let mage: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const coins = () => self().inventory.amount(gameId('rs:coins'));
    const chat = async () => (await player.look(1)).chat.map(({ text }) => text);
    const look = (changes: Partial<ReturnType<typeof self>['appearance']>): void => {
        self().appearance = { ...self().appearance, ...changes };
    };
    const has = (amount: number): void => {
        self().inventory.clear();
        if (amount > 0) {
            self().giveItem({ itemId: gameId('rs:coins'), amount });
        }
    };

    const talkTo = async (npc: Npc, choices: string[], screen?: number): Promise<string> => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        for (let tick = 0; tick < 5 && screen !== undefined && (await player.look(0)).interfaces.screen !== screen; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).interfaces.screen).toBe(screen ?? null);
        return said;
    };
    const press = async (screen: number, child: number): Promise<void> => {
        await player.click(`widget:${(screen << 16) | child}`);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 115 });
        hairdresser = await scene.spawnNpc('rs:hairdresser', { x: 3220, y: 3220 }, 'SOUTH');
        mage = await scene.spawnNpc('rs:make_over_mage', { x: 3224, y: 3220 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("cuts and colours a man's hair for 1000 coins", async () => {
        has(1500);
        look({ gender: 0, head: 0, hairColor: 0 });
        const said = await talkTo(hairdresser, ["I'd like a haircut please."], MANS_HAIR);
        expect(said).toContain('Perhaps a shave too?');
        expect(said).toContain('only 1000 gold coins.');
        // The dreadlocks alone will not do
        await press(MANS_HAIR, 135);
        await press(MANS_HAIR, 98);
        expect(await chat()).toContain('You must make a selection from both categories.');
        await press(MANS_HAIR, 126);
        expect([(await player.varp(261)).value, (await player.varp(262)).value]).toEqual([2, 5]);
        await press(MANS_HAIR, 98);
        expect(await talkThrough(player, time)).toContain('Hope you like the new do!');
        expect(self().appearance).toMatchObject({ head: 1, hairColor: 4 });
        expect(coins()).toBe(500);
    });

    it('turns away a man without the price, and shaves one who has it', async () => {
        expect(await talkTo(hairdresser, ["I'd like a shave please."])).toContain("I'm not running a charity here!");
        has(1000);
        await talkTo(hairdresser, ["I'd like a shave please."], SHAVE);
        // The moustache, in the first colour
        await press(SHAVE, 141);
        await press(SHAVE, 127);
        await press(SHAVE, 104);
        expect(await talkThrough(player, time)).toContain('Mmm... very distinguished!');
        expect(self().appearance).toMatchObject({ facialHair: 13, hairColor: 0, head: 1 });
        expect(coins()).toBe(0);
    });

    it("cuts a woman's hair for 2000", async () => {
        has(2000);
        look({ gender: 1, head: 45 });
        const said = await talkTo(hairdresser, ["I'd like a haircut please."], WOMANS_HAIR);
        expect(said).toContain('Good afternoon madam. In need of a haircut are we?');
        expect(said).not.toContain('shave');
        await press(WOMANS_HAIR, 141);
        await press(WOMANS_HAIR, 135);
        await press(WOMANS_HAIR, 99);
        expect(await talkThrough(player, time)).toContain('It really suits you!');
        expect(self().appearance).toMatchObject({ head: 50, hairColor: 11 });
        expect(coins()).toBe(0);
    });

    it('has the mage change skin and gender, clothes and all, for 3000 coins', async () => {
        has(6000);
        look({ gender: 0, head: 2, facialHair: 13, torso: 21, arms: 29, legs: 39, hands: 33, feet: 42, skinColor: 0 });
        await talkTo(mage, ['Sure. Do it.'], MAKE_OVER);
        await press(MAKE_OVER, 88);
        expect(await chat()).toContain("You haven't changed anything.");
        await press(MAKE_OVER, 113);
        await press(MAKE_OVER, 100);
        await press(MAKE_OVER, 88);
        expect(await talkThrough(player, time)).toContain('Uh... Thanks, I guess.');
        expect(self().appearance).toMatchObject({ gender: 1, head: 48, torso: 56, arms: 65, legs: 76, hands: 67, feet: 79, skinColor: 7 });

        await talkTo(mage, ["Tell me more about this 'make-over'.", 'Sure. Do it.'], MAKE_OVER);
        await press(MAKE_OVER, 101);
        await press(MAKE_OVER, 88);
        await talkThrough(player, time);
        expect(self().appearance).toMatchObject({ gender: 0, head: 2, facialHair: 14, torso: 18, skinColor: 7 });
        expect(coins()).toBe(0);
        expect(await talkTo(mage, ['Sure. Do it.'])).toContain("Come back with 3000 coins, and I'll get started.");
    });

    it("sells a copy of the mage's amulet for 100 coins", async () => {
        const buy = ['Cool amulet! Can I have one?', 'Sure, here you go.'];
        expect(await talkTo(mage, buy)).toContain("Oh, I don't have enough money for that.");
        has(150);
        expect(await talkTo(mage, buy)).toContain('You receive an amulet in exchange for 100 coins.');
        expect([self().inventory.amount(gameId('rs:yin_yang_amulet')), coins()]).toEqual([1, 50]);
    });

    it('has the mage change too, every 401 ticks, but not while a player is choosing', async () => {
        const untilChanged = async (key: string, most: number): Promise<number> => {
            for (let tick = 1; tick <= most; tick++) {
                await time.advance(1);
                if (mage.key === key) {
                    return tick;
                }
            }
            throw new Error(`Still ${mage.key} after ${most} ticks.`);
        };
        const nameOf = async () => (await player.look(12)).entities.find(entity => entity.index === mage.worldIndex)?.id;
        await untilChanged('rs:make_over_mage:2676', 410);
        await time.advance(1);
        expect(await nameOf()).toBe(2676);
        expect(await untilChanged('rs:make_over_mage', 410)).toBe(400);

        // Once more, with the screen open past the hour
        has(3000);
        await time.advance(370);
        await talkTo(mage, ['Sure. Do it.'], MAKE_OVER);
        await time.advance(60);
        expect(mage.key).toBe('rs:make_over_mage');
        self().interfaceState.closeAllSlots();
        expect(await untilChanged('rs:make_over_mage:2676', 5)).toBeLessThanOrEqual(4);
        expect(await talkTo(mage, ['No thanks.'])).toContain('Ehhh... suit yourself.');
    }, 240_000);
});
