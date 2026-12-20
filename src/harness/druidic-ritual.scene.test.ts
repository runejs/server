import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Druidic Ritual played through the client: Kaqemeex at the stone circle north of Taverley, Sanfew upstairs in the
 * village, the ladder down into Taverley Dungeon, the prison doors before the Cauldron of Thunder waking the two suits
 * of armour one after the other (killed in ordinary fights), the doors opening once both are down, the four raw meats
 * dipped in the cauldron, a relog, the meats to Sanfew, and Kaqemeex's Herblore fundamentals, 250 Herblore XP and 4
 * quest points; the journal at each step.
 */
describe('Druidic Ritual', () => {
    const SEED = 123;
    const QUEST = 'rs:druidic_ritual';
    const INVENTORY_TAB = 3;
    const BY_KAQEMEEX = { x: 2924, y: 3483, level: 0 };
    const BY_SANFEW = { x: 2897, y: 3428, level: 1 };
    const BY_THE_LADDER = { x: 2884, y: 3396, level: 0 };
    const LADDER_AT = { x: 2884, y: 3397 };
    const OUTSIDE_THE_DOORS = { x: 2888, y: 9830, level: 0 };
    const DOOR_AT = { x: 2889, y: 9830 };
    const CAULDRON_AT = { x: 2893, y: 9831 };
    const NORTH_SUIT_AT = { x: 2887, y: 9832 };
    const SOUTH_SUIT_AT = { x: 2887, y: 9829 };
    const RUNE_SCIMITAR = 1333;
    const RAW_MEATS = ['rs:raw_rat_meat', 'rs:raw_beef', 'rs:raw_bear_meat', 'rs:raw_chicken'];
    const ENCHANTED_MEATS = ['rs:enchanted_rat', 'rs:enchanted_beef', 'rs:enchanted_bear', 'rs:enchanted_chicken'];
    const HERBLORE_XP_REWARD = 250;
    const QUEST_REWARD_INTERFACE = 277;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    /** Messages until one of them is `last`, or the ticks run out. */
    const messagesUntil = async (last: string, ticks = 60): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(last); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (to: { x: number; y: number; level: number }) => {
        server().teleport(new Position(to.x, to.y, to.level));
        await time.advance(3);
    };
    /** An NPC in view and in the mouse's reach: they wander, so the player waits for one to come into it. */
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith(option));
            if (npc && row) {
                return { npc, row };
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach for ${option}.`);
            }
            // In view but off the screen's edge, or behind something: the camera swings round, as a player turns it
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(name, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    const objectAt = async (name: string, where: { x: number; y: number }) => {
        const found = (await player.look(8)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === where.x && seen.at.y === where.y,
        );
        if (!found) {
            const near = (await player.look(3)).entities
                .filter(seen => seen.type === 'object')
                .map(seen => `${seen.name}@${seen.at.x},${seen.at.y}`);
            throw new Error(`No ${name} at ${where.x},${where.y} in view; near: ${near.join(' ')}`);
        }
        return found;
    };
    /** Uses an inventory item on an object, as a player does: Use on the item, then the object's Use row. */
    const useOnObject = async (key: string, name: string, where: { x: number; y: number }) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
        const target = await objectAt(name, where);
        const row = (await player.menuFor(target.ref)).menu.find(each => each.option.startsWith('Use'));
        if (!row) {
            throw new Error(`No Use row on ${name}.`);
        }
        await player.click(target.ref, row.option);
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, 'Druidic Ritual');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };
    const suitsAwake = () => scene.world.npcList.filter(npc => npc?.key === 'rs:suit_of_armour' && npc.exists);
    /** Opens the prison doors from the outside: a standing suit comes to life, and is fought down. */
    /** A suit of armour standing beside the doors, as the client sees it. */
    const suitStandsAt = async (at: { x: number; y: number }) =>
        (await player.look(8)).entities.some(
            seen => seen.type === 'object' && seen.name === 'Suit of armour' && seen.at.x === at.x && seen.at.y === at.y,
        );
    /**
     * Opens the prison doors from the outside: the suit standing at `at` comes to life there and the doors stay shut;
     * it is fought down in an ordinary fight.
     */
    const wakeAndKillSuit = async (at: { x: number; y: number }): Promise<string[]> => {
        expect(await suitStandsAt(at)).toBe(true);
        await player.click((await objectAt('Prison door', DOOR_AT)).ref, 'Open');
        const said = await messagesUntil('Suddenly the suit of armour comes to life!', 10);
        const awake = suitsAwake();
        expect(awake).toHaveLength(1);
        expect([awake[0].position.x, awake[0].position.y]).toEqual([at.x, at.y]);
        expect(await suitStandsAt(at)).toBe(false);
        expect(server().position.x).toBe(OUTSIDE_THE_DOORS.x);
        const strengthXp = server().skills.strength.exp + server().skills.attack.exp + server().skills.defence.exp;
        const { npc } = await npcInReach('Suit of armour', 'Attack');
        await player.click(npc.ref, 'Attack');
        for (let tick = 0; tick < 100 && suitsAwake().length > 0; tick++) {
            await time.advance(1);
        }
        expect(suitsAwake()).toHaveLength(0);
        // Killed, not gone: the fight's experience is the player's
        expect(server().skills.strength.exp + server().skills.attack.exp + server().skills.defence.exp).toBeGreaterThan(strengthXp);
        await time.advance(2);
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_KAQEMEEX,
            // The suits of armour attack whoever wakes them; this player fights them down and does not hit back unasked
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the journal say where to start', async () => {
        const read = await journal();
        expect(read.text).toContain('I can start this quest by speaking to');
        expect(read.text).toContain('Druids Circle');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('starts with Kaqemeex, who sends the player to Sanfew', async () => {
        const said = await talkTo('Kaqemeex', ["I'm in search of a quest.", 'Ok, I will try and help.']);
        expect(said).toContain('What brings you to our holy monument?');
        expect(said).toContain('That used to be OUR stone circle.');
        expect(said).toContain('Okay, I will try and help.');
        expect(said).toContain('speak to my fellow druid, Sanfew, who is working on the purification ritual.');
        expect(stage()).toBe(1);
        expect(await talkTo('Kaqemeex')).toContain('You will need to speak to my fellow druid Sanfew');
        expect((await journal()).text).toContain('I should speak to');
    }, 180_000);

    it('has Sanfew ask for four meats dipped in the Cauldron of Thunder', async () => {
        await goTo(BY_SANFEW);
        const said = await talkTo('Sanfew', ["I've been sent to help purify the Varrock stone circle.", 'Where can I find this cauldron?']);
        expect(said).toContain("What can I do for you young 'un?");
        expect(said).toContain('Each meat has to be dipped individually into the Cauldron of Thunder');
        expect(said).toContain('mysterious underground halls');
        expect(stage()).toBe(2);
        const read = await journal();
        expect(read.text).toContain('raw bear meat');
        expect(read.text).toContain('Cauldron of Thunder');
        expect(read.clipped).toEqual([]);
        // Without the meats: not yet
        expect(await talkTo('Sanfew', ["I'll get on with it."])).toContain('No, not yet...');
        expect(stage()).toBe(2);
    }, 180_000);

    it('climbs down the ladder in Taverley into the dungeon', async () => {
        await goTo(BY_THE_LADDER);
        const ladder = await objectAt('Ladder', LADDER_AT);
        expect(ladder.options).toContain('Climb-Down');
        await player.click(ladder.ref, 'Climb-Down');
        for (let tick = 0; tick < 10 && server().position.y < 9000; tick++) {
            await time.advance(1);
        }
        expect(server().position.y).toBeGreaterThan(9000);
    }, 120_000);

    it('wakes the two suits of armour at the prison doors, one at a time, and goes through once both are down', async () => {
        await goTo(OUTSIDE_THE_DOORS);
        expect(await wakeAndKillSuit(NORTH_SUIT_AT)).toContain('Suddenly the suit of armour comes to life!');
        await goTo(OUTSIDE_THE_DOORS);
        expect(await wakeAndKillSuit(SOUTH_SUIT_AT)).toContain('Suddenly the suit of armour comes to life!');
        await goTo(OUTSIDE_THE_DOORS);
        await player.click((await objectAt('Prison door', DOOR_AT)).ref, 'Open');
        for (let tick = 0; tick < 6 && server().position.x !== DOOR_AT.x; tick++) {
            await time.advance(1);
        }
        expect([server().position.x, server().position.y]).toEqual([DOOR_AT.x, DOOR_AT.y]);
        expect(suitsAwake()).toHaveLength(0);
    }, 240_000);

    it('dips each raw meat in the Cauldron of Thunder', async () => {
        for (const key of RAW_MEATS) {
            server().giveItem(key);
        }
        await time.advance(1);
        const said: string[] = [];
        for (const [index, key] of RAW_MEATS.entries()) {
            await useOnObject(key, 'Cauldron of Thunder', CAULDRON_AT);
            const name = ['raw rat meat', 'raw beef', 'raw bear meat', 'raw chicken'][index];
            said.push(...(await messagesUntil(`You dip the ${name} in the cauldron.`, 15)));
        }
        expect(said).toEqual(
            expect.arrayContaining([
                'You dip the raw rat meat in the cauldron.',
                'You dip the raw beef in the cauldron.',
                'You dip the raw bear meat in the cauldron.',
                'You dip the raw chicken in the cauldron.',
            ]),
        );
        expect(RAW_MEATS.map(held)).toEqual([0, 0, 0, 0]);
        expect(ENCHANTED_MEATS.map(held)).toEqual([1, 1, 1, 1]);
    }, 240_000);

    it('keeps the stage and the meats over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(2);
        expect(ENCHANTED_MEATS.map(held)).toEqual([1, 1, 1, 1]);
        expect((await journal()).text).toContain('in the dungeon South');
    }, 120_000);

    it('gives Sanfew the enchanted meats', async () => {
        await goTo(BY_SANFEW);
        const said = await talkTo('Sanfew');
        expect(said).toContain('Did you bring me the required ingredients for the potion?');
        expect(said).toContain('Yes, I have all four now!');
        expect(said).toContain('Now go and talk to Kaqemeex');
        expect(said).not.toContain("What can I do for you young 'un?");
        expect(stage()).toBe(3);
        expect(ENCHANTED_MEATS.map(held)).toEqual([0, 0, 0, 0]);
        const read = await journal();
        expect(read.text).toContain('I did this and gave them to Sanfew.');
        expect(read.text).toContain('claim my');
    }, 180_000);

    it('has Kaqemeex teach the fundamentals of Herblore, and completes the quest', async () => {
        await goTo(BY_KAQEMEEX);
        const herbloreXp = server().skills.herblore.exp;
        const said = await talkTo('Kaqemeex');
        expect(said).toContain('I have word from Sanfew');
        expect(said).toContain("Let's try an example Attack potion:");
        expect(said).toContain('Thanks for your help.');
        // The scroll as the conversation ends: the client shows the quest reward interface
        expect((await player.interfaces()).interfaces.screen).toBe(QUEST_REWARD_INTERFACE);
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(server().skills.herblore.exp - herbloreXp).toBe(HERBLORE_XP_REWARD);
        expect(server().skills.getLevel('herblore')).toBe(3);
        expect(server().getQuestPoints()).toBe(4);
        const read = await journal();
        expect(read.text).toContain('Kaqemeex then taught me the basics of the skill Herblore.');
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(read.clipped).toEqual([]);
    }, 240_000);

    it('has Kaqemeex and Sanfew’s lines for after', async () => {
        expect(await talkTo('Kaqemeex', ['Very well, thank you.'])).toContain('How is the Herblore going?');
        await goTo(BY_SANFEW);
        expect(await talkTo('Sanfew', ['Have you any more work for me, to help reclaim the circle?'])).toContain(
            "Well, not right now I don't think young 'un.",
        );
    }, 180_000);
});
