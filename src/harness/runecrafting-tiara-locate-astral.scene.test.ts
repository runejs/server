import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Three runecrafting pieces that were missing. A tiara and the altar's talisman bind into its tiara, for the tiara's
 * XP (OSRS wiki: Tiara; Lost City 377's lines). A talisman's Locate says where its ruins are, as OSRS recording
 * stats/83 has it from (3682, 3709): "The talisman pulls towards the south-west."; inside its temple, underground and
 * for the Death talisman it says Lost City 377's lines. The Astral altar on Lunar Isle (the 435's object 17010,
 * released 24 July 2006) binds pure essence into astral runes from level 40, for 8.7 XP each.
 */
const id = (key: string): number => findItem(key)!.gameId;
const BY_AIR_ALTAR = new Position(2843, 4832, 0);
const ASTRAL_ALTAR_SIDE = new Position(2156, 3866, 0);

const said = (observations: Observation[]) =>
    observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

describe('tiaras, Locate and the Astral altar', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.items.filter(item => item?.itemId === id(key)).reduce((sum, item) => sum + item!.amount, 0);
    const xp = () => self().skills.get(Skill.RUNECRAFTING).exp;
    const slotOf = (key: string) => self().inventory.items.findIndex(item => item?.itemId === id(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 47 });
        scene.placePlayer({
            at: { x: BY_AIR_ALTAR.x, y: BY_AIR_ALTAR.y },
            skills: { runecrafting: 40 },
            inventory: [id('rs:tiara'), id('rs:air_talisman'), id('rs:death_talisman'), id('rs:tiara')],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const useOn = async (key: string, objectName: string, range = 10): Promise<Observation[]> => {
        const target = (await player.look(range)).entities.find(e => e.type === 'object' && e.name === objectName)!;
        await player.click(`item:${slotOf(key)}`, 'Use');
        await player.click(target.ref);
        const seen: Observation[] = [];
        for (let tick = 0; tick < 5; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return seen;
    };

    const locate = async (key: string): Promise<string[]> => {
        await player.click(`item:${slotOf(key)}`, 'Locate');
        const seen = [...(await time.advance(1)).observations, ...(await time.advance(1)).observations];
        return said(seen);
    };

    it('binds a tiara and the air talisman into an air tiara, for 25 XP', async () => {
        const before = xp();
        const seen = await useOn('rs:tiara', 'Altar');
        expect(said(seen)).toContain('You bind the power of the talisman into your Tiara.');
        expect(count('rs:air_tiara')).toBe(1);
        expect(count('rs:tiara')).toBe(1);
        expect(count('rs:air_talisman')).toBe(0);
        expect(xp() - before).toBeCloseTo(25, 5);
    });

    it('says what is missing when the talisman is not there', async () => {
        const seen = await useOn('rs:tiara', 'Altar');
        expect(said(seen)).toContain('You need an Air talisman to bind a Tiara here.');
        expect(count('rs:tiara')).toBe(1);
    });

    it('locates: inside the temple, the Death talisman, underground, and from where the recording stood', async () => {
        self().inventory.add({ itemId: id('rs:air_talisman'), amount: 1 });
        await time.advance(1);
        expect(await locate('rs:air_talisman')).toContain('You are standing in the Air temple.');
        expect(await locate('rs:death_talisman')).toContain("The talisman doesn't seem to work. Maybe the ruins are deep underground.");

        self().teleport(new Position(3226, 9800, 0));
        await time.advance(3);
        expect(await locate('rs:air_talisman')).toContain("The talisman doesn't seem to work here...");

        self().teleport(new Position(3682, 3709, 0));
        await time.advance(3);
        expect(await locate('rs:air_talisman')).toContain('The talisman pulls towards the south-west.');

        // South of the air ruins (2985, 3292), and level with them to the west
        self().teleport(new Position(2985, 3250, 0));
        await time.advance(3);
        expect(await locate('rs:air_talisman')).toContain('The talisman pulls towards the north.');
        self().teleport(new Position(3020, 3292, 0));
        await time.advance(3);
        expect(await locate('rs:air_talisman')).toContain('The talisman pulls towards the west.');
    });

    it('binds astral runes at the Astral altar from level 40, for 8.7 XP each, from pure essence only', async () => {
        self().teleport(ASTRAL_ALTAR_SIDE);
        for (let i = 0; i < 3; i++) {
            self().inventory.add({ itemId: id('rs:pure_essence'), amount: 1 });
        }
        self().inventory.add({ itemId: id('rs:rune_essence'), amount: 1 });
        await time.advance(3);
        const altar = (await player.look(10)).entities.find(e => e.type === 'object' && e.name === 'Altar' && e.options.includes('Craft-rune'))!;
        expect(altar).toBeDefined();
        const before = xp();
        // Praying is no crafting
        await player.click(altar.ref, 'Pray');
        await time.advance(8);
        expect(count('rs:pure_essence')).toBe(3);
        expect(count('rs:astral_rune')).toBe(0);
        await player.click(altar.ref, 'Craft-rune');
        for (let tick = 0; tick < 6 && count('rs:astral_rune') === 0; tick++) {
            await time.advance(1);
        }
        expect(count('rs:astral_rune')).toBe(3);
        expect(count('rs:rune_essence')).toBe(1);
        expect(xp() - before).toBeCloseTo(26.1, 5);
    });
});
