import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Enter the Abyss played through the client: the Mage of Zamorak in the Wilderness sends the player to Varrock, where he stands only from
 * then on; the scrying orb is taken to the Rune Essence mine by three wizards; he gives his notes, a pouch and the experience; and
 * he teleports the player into the Abyss once he has warned them of it.
 */
describe('Enter the Abyss', () => {
    const QUEST = 'rs:enter_the_abyss';
    const VARP = 492;
    const MAGE = 'Mage of Zamorak';
    const EMPTY_ORB = 'rs:scrying_orb:5519';
    const FULL_ORB = 'rs:scrying_orb';
    const WILDERNESS = { x: 3106, y: 3556, level: 0 };
    const CHAOS_TEMPLE = { x: 3259, y: 3385, level: 0 };
    const WIZARDS = {
        Aubury: { x: 3253, y: 3401, level: 0 },
        Sedridor: { x: 3104, y: 9571, level: 0 },
        'Wizard Cromperty': { x: 2683, y: 3323, level: 0 },
    };
    const INVENTORY_SIZE = 28;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const held = (key: string) => server().inventory.amount(id(key));
    const shownStage = async () => (await player.varp(VARP)).value;
    const inTheMine = () =>
        server().position.x >= 2880 && server().position.x < 2944 && server().position.y >= 4800 && server().position.y < 4864;
    const inTheAbyss = () => server().position.x >= 3008 && server().position.x < 3072 && server().position.y >= 4800;
    const chat = async (): Promise<string[]> => (await player.look(0)).chat.map(line => line.text);
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().interfaceState.closeAllSlots();
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const seen = async (name: string) => (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.name === name);
    /** Clicks an NPC's option once it is in the mouse's reach: they wander, so the camera swings round to one off screen. */
    const clickNpc = async (name: string, option: string): Promise<void> => {
        for (let tries = 0; tries < 20; tries++) {
            const npc = await seen(name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            if (npc && menu?.menu.some(row => row.option.startsWith(option))) {
                await player.click(npc.ref, option);
                return;
            }
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
        throw new Error(`${name} never came within the player's reach for ${option}.`);
    };
    const talkToMage = async (choices: string[] = []): Promise<string> => {
        await clickNpc(MAGE, 'Talk-to');
        const said = await talkThrough(player, time, choices, 400);
        await time.advance(1);
        return said;
    };
    const teleportedBy = async (wizard: keyof typeof WIZARDS): Promise<void> => {
        await goTo(WIZARDS[wizard]);
        await clickNpc(wizard, 'Teleport');
        for (let tick = 0; tick < 25 && !inTheMine(); tick++) {
            await time.advance(1);
        }
        expect(inTheMine()).toBe(true);
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 149, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: WILDERNESS, skills: { hitpoints: 99, defence: 99, prayer: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('begins only for a player who has done Rune Mysteries', async () => {
        expect(await talkToMage()).toContain('You should leave.');
        expect(quest().progress).toBe(0);
        await goTo(CHAOS_TEMPLE);
        expect(await seen(MAGE)).toBeUndefined();
        server().setQuestProgress('rs:rune_mysteries', 'complete');
        await time.advance(2);
        await goTo(WILDERNESS);
        expect(await talkToMage()).toContain("Meet me in Varrock's Chaos Temple. Here is not the place to talk.");
        expect(await talkToMage()).toContain('I already told you! Meet me in the Varrock Chaos Temple!');
        expect(await shownStage()).toBe(1);
    });

    it('has him in Varrock now, where he sells nothing and can be refused', async () => {
        await goTo(CHAOS_TEMPLE);
        const pestered = await talkToMage(["I'd like to buy some runes!", "I'm going to stand here annoying you."]);
        expect(pestered).toContain('Be QUIET or be DEAD!');
        expect(pestered).toContain('Wow, what a grouch...');
        const refused = await talkToMage(['All hail Zamorak!', 'Where do you get your runes from?', 'No']);
        expect(refused).toContain('Help the Zamorakian Mage?');
        expect(refused).toContain('I will achieve my goals elsewhere.');
        expect(quest().progress).toBe(1);
    });

    it('gives the scrying orb to a player with room for it', async () => {
        for (let slot = 0; slot < INVENTORY_SIZE; slot++) {
            server().inventory.set(slot, { itemId: id('rs:pot'), amount: 1 });
        }
        const full = await talkToMage(['Where do you get your runes from?', 'Yes']);
        expect(full).toContain('Come and speak to me again when you have some free space in your inventory.');
        expect(quest().progress).toBe(1);
        server().inventory.clear();
        const said = await talkToMage(['Where do you get your runes from?', 'Yes']);
        expect(said).toContain('substance is a heavily stockpiled resource at the Wizards Tower.');
        expect(said).toContain('Is that all clear, stranger?');
        expect(held(EMPTY_ORB)).toBe(1);
        expect(await shownStage()).toBe(2);
    });

    it('answers for the orb: what it is for, one lost, one in the bank', async () => {
        const said = await talkToMage(["You're not going to use this for evil are you?", "Nope, that's it!"]);
        expect(said).toContain('I promise you that any knowledge you provide me with,');
        expect(said).toContain("And don't call me 'boss'.");
        server().inventory.clear();
        server().bank.add({ itemId: id(EMPTY_ORB), amount: 1 });
        expect(await talkToMage(['Can I have another crystal ball thing?', "Nope, that's it!"])).toContain('You have it in your bank.');
        expect(held(EMPTY_ORB)).toBe(0);
        server().bank.clear();
        expect(await talkToMage(['What am I supposed to be doing again?', "Nope, that's it!"])).toContain('Incompetent fool.');
        expect(held(EMPTY_ORB)).toBe(1);
    });

    it('fills the orb by the third different wizard, on landing', async () => {
        await teleportedBy('Aubury');
        await teleportedBy('Aubury');
        await teleportedBy('Sedridor');
        expect(held(EMPTY_ORB)).toBe(1);
        await teleportedBy('Wizard Cromperty');
        expect(held(EMPTY_ORB)).toBe(0);
        expect(held(FULL_ORB)).toBe(1);
        expect(await chat()).toContain('Your scrying orb has absorbed enough teleport information.');
    }, 240_000);

    it('takes the orb, then gives the notes, the pouch and the experience, the level gained shown last', async () => {
        await goTo(CHAOS_TEMPLE);
        expect(await talkToMage()).toContain('Speak to me in a small while.');
        expect(held(FULL_ORB)).toBe(0);
        expect(await shownStage()).toBe(3);
        const before = server().skills.runecrafting.exp;
        const said = await talkToMage();
        expect(said).toContain('You told me that you would help me with RuneCrafting!');
        // The level gained comes once his last word is read, and nothing after it
        expect(said).toMatch(
            /Read my research notes, they may enlighten you somewhat\. Congratulations, you just advanced a runecraft level\. Your runecraft level is now 9\./,
        );
        expect(held('rs:abyssal_book')).toBe(1);
        expect(held('rs:small_pouch')).toBe(1);
        expect(server().skills.runecrafting.exp - before).toBe(1000);
        expect(quest().complete).toBe(true);
        expect(await shownStage()).toBe(4);
        expect(server().interfaceState.getWidget('screen')).toBeFalsy();
    });

    it('teleports no one he has not warned', async () => {
        await goTo(WILDERNESS);
        await clickNpc(MAGE, 'Teleport');
        const said = await talkThrough(player, time);
        expect(said).toContain('I cannot let you enter without full warning. Speak to me again in Varrock.');
        expect(inTheAbyss()).toBe(false);
    });

    it('will not talk to a player in another god’s things', async () => {
        await goTo(CHAOS_TEMPLE);
        server().equipment.set(2, { itemId: id('rs:holy_symbol'), amount: 1 });
        expect(await talkToMage()).toContain('How dare you wear such disrespectful attire in this holy place?');
        await goTo(WILDERNESS);
        expect(await talkToMage()).toContain("I don't speak to Saradominist filth.");
        server().equipment.set(2, null);
    });

    it('warns the player in Varrock, and teleports them ever after', async () => {
        await goTo(CHAOS_TEMPLE);
        const said = await talkToMage(["So what is this 'abyss' stuff?", 'Is this abyss dangerous?', 'Can you teleport me there now?']);
        expect(said).toContain("when you enter this dimension you will be 'skulled' and your prayer will be drained.");
        expect(said).toContain("Meet me in the wilderness where you spoke to me before, and right click to find the 'teleport' option.");
        await scene.relog(time);
        await time.advance(3);
        expect(await shownStage()).toBe(4);
        await goTo(WILDERNESS);
        // One box, and no offer after it
        expect(await talkToMage()).toMatch(/This is no place to talk! Meet me at the Varrock Chaos Temple!( Click here to continue)?$/);
        expect(inTheAbyss()).toBe(false);
        await clickNpc(MAGE, 'Teleport');
        for (let tick = 0; tick < 15 && !inTheAbyss(); tick++) {
            await time.advance(1);
        }
        expect(inTheAbyss()).toBe(true);
    });
});
