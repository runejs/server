import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';

/**
 * Druidic Ritual played through the client: Kaqemeex at the stone circle north of Taverley, Sanfew upstairs in the
 * village, the ladder down into Taverley Dungeon, the prison doors before the Cauldron of Thunder waking the two suits
 * of armour, the one beside the clicked leaf first, the doors opening once neither stands though one is alive, the four raw
 * meats dipped in the cauldron, a relog, the meats to Sanfew, and the end as films of 2006-07 have it: Kaqemeex's word, the
 * scroll, and once it is closed the fundamentals of Herblore and the level gained; the journal at each step.
 */
describe('Druidic Ritual', () => {
    const SEED = 123;
    const QUEST = 'rs:druidic_ritual';
    const INVENTORY_TAB = 3;
    const BY_KAQEMEEX = { x: 2924, y: 3483, level: 0 };
    const BY_SANFEW = { x: 2897, y: 3428, level: 1 };
    const BY_THE_LADDER = { x: 2884, y: 3396, level: 0 };
    const LADDER_AT = { x: 2884, y: 3397 };
    /** Before the south leaf, 2144. */
    const OUTSIDE_THE_DOORS = { x: 2888, y: 9830, level: 0 };
    const DOOR_AT = { x: 2889, y: 9830 };
    const COMES_TO_LIFE = 'Suddenly the suit of armour comes to life!';
    const HERBLORE_LEVEL_UP = 'Your herblore level is now 3.';
    const CAULDRON_AT = { x: 2893, y: 9831 };
    const NORTH_SUIT_AT = { x: 2887, y: 9832 };
    const SOUTH_SUIT_AT = { x: 2887, y: 9829 };
    const RUNE_SCIMITAR = 1333;
    const RAW_MEATS = ['rs:raw_rat_meat', 'rs:raw_beef', 'rs:raw_bear_meat', 'rs:raw_chicken'];
    const ENCHANTED_MEATS = ['rs:enchanted_rat', 'rs:enchanted_beef', 'rs:enchanted_bear', 'rs:enchanted_chicken'];
    const HERBLORE_XP_REWARD = 250;
    const MASTERY_XP = 13_034_431;
    const QUEST_REWARD_INTERFACE = 277;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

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
    /** A suit of armour standing beside the doors, as the client sees it. */
    const suitStandsAt = async (at: { x: number; y: number }) =>
        (await player.look(8)).entities.some(
            seen => seen.type === 'object' && seen.name === 'Suit of armour' && seen.at.x === at.x && seen.at.y === at.y,
        );
    /** Clicks the south leaf from the outside: the suit at `at` is awake on its own tile, and the doors stay shut. What was said. */
    const wakeSuit = async (at: { x: number; y: number }): Promise<string[]> => {
        expect(await suitStandsAt(at)).toBe(true);
        const before = suitsAwake();
        await player.click((await objectAt('Prison door', DOOR_AT)).ref, 'Open');
        const said: string[] = [];
        for (let tick = 0; tick < 6 && suitsAwake().length === before.length; tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        const [awake] = suitsAwake().filter(npc => !before.includes(npc));
        expect([awake!.position.x, awake!.position.y]).toEqual([at.x, at.y]);
        said.push(...messages((await time.advance(1)).observations));
        expect(await suitStandsAt(at)).toBe(false);
        expect(server().position.x).toBe(OUTSIDE_THE_DOORS.x);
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
        heard = listen(time);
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
        expect(said).toContain('Ok, I will try and help.');
        expect(said).toContain('speak to my fellow Sanfew who is working on the purification ritual. He knows better than I');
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

    it('wakes the suit beside the leaf clicked, then the other without a word, and opens once neither stands', async () => {
        await goTo(OUTSIDE_THE_DOORS);
        expect(await wakeSuit(SOUTH_SUIT_AT)).toContain(COMES_TO_LIFE);
        const strengthXp = server().skills.strength.exp + server().skills.attack.exp + server().skills.defence.exp;
        const { npc } = await npcInReach('Suit of armour', 'Attack');
        await player.click(npc.ref, 'Attack');
        for (let tick = 0; tick < 100 && suitsAwake().length > 0; tick++) {
            await time.advance(1);
        }
        // Killed, not gone: the fight's experience is the player's
        expect(suitsAwake()).toHaveLength(0);
        expect(server().skills.strength.exp + server().skills.attack.exp + server().skills.defence.exp).toBeGreaterThan(strengthXp);

        await goTo(OUTSIDE_THE_DOORS);
        expect(await wakeSuit(NORTH_SUIT_AT)).not.toContain(COMES_TO_LIFE);
        heard.splice(0);
        await player.click((await objectAt('Prison door', DOOR_AT)).ref, 'Open');
        for (let tick = 0; tick < 6 && server().position.x !== DOOR_AT.x; tick++) {
            await time.advance(1);
        }
        expect([server().position.x, server().position.y]).toEqual([DOOR_AT.x, DOOR_AT.y]);
        // iron_door_open: uWhSsATZubQ (27 February 2013) 9:44.3; OSRS recording 3250
        expect(heard.map(({ id }) => id)).toContain(71);
        expect(suitsAwake()).toHaveLength(1);
    }, 240_000);

    it('dips each raw meat in the Cauldron of Thunder', async () => {
        for (const key of RAW_MEATS) {
            server().giveItem(key);
        }
        await time.advance(1);
        const said: string[] = [];
        heard.splice(0);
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
        // In silence: the same film, 9:44 to 9:59
        expect(heard).toEqual([]);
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

    it('completes the quest as Kaqemeex says so, and has him teach the fundamentals once the scroll is closed', async () => {
        await goTo(BY_KAQEMEEX);
        const herbloreXp = server().skills.herblore.exp;
        const word = await talkTo('Kaqemeex');
        expect(word).toContain('I have word from Sanfew');
        expect(word).not.toContain('Herblore is the skill of working with herbs');
        expect((await player.interfaces()).interfaces.screen).toBe(QUEST_REWARD_INTERFACE);
        const scroll = ((await player.interfaces()).widgets.screen ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text);
        expect(scroll).toEqual(
            expect.arrayContaining([
                'You have completed the Druidic Ritual Quest!',
                '4 Quest Points',
                '250 Herblore XP',
                'Access to Herblore skill',
            ]),
        );
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(server().skills.herblore.exp - herbloreXp).toBe(HERBLORE_XP_REWARD);
        expect(server().skills.getLevel('herblore')).toBe(3);
        expect(server().getQuestPoints()).toBe(4);

        // Nothing under the scroll; closed, the explanation from its first line to its last, and only then the level
        server().interfaceState.closeWidget('screen');
        const said = await talkThrough(player, time, [], 200);
        expect(said).toContain('I will now explain the fundamentals of Herblore:');
        expect(said).toContain("Let's try an example Attack potion:");
        expect(said).toContain('Good luck with your Herblore practices, Good day Adventurer.');
        expect(said).toContain('Thanks for your help.');
        // The level's box after his last word, not lost under his first
        expect(said.indexOf(HERBLORE_LEVEL_UP)).toBeGreaterThan(said.indexOf('Thanks for your help.'));
        const read = await journal();
        expect(read.text).toContain('Kaqemeex then taught me the basics of the skill Herblore.');
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(read.clipped).toEqual([]);
    }, 240_000);

    it('sells the Skillcape of Herblore to a master of it, and tells anybody else what it takes', async () => {
        const asked = await talkTo('Kaqemeex', ['What must I do to wear a Herblore skillcape?']);
        expect(asked).toContain('When you have achieved a level of 99, come back and talk to me again.');
        const { exp, level } = server().skills.herblore;
        server().skills.setExp('herblore', MASTERY_XP);
        server().giveItem({ itemId: id('rs:coins'), amount: 99_000 });
        const sold = await talkTo('Kaqemeex', ['May I buy a Herblore skillcape, please?', "Okay, here's 99,000 coins."]);
        expect(sold).toContain('Most certainly; it has been a pleasure to watch you grow as a herbalist.');
        expect(sold).not.toContain('Nardah');
        // Trimmed: this player has other skills at 99
        expect(['rs:herblore_cape_t', 'rs:herblore_hood', 'rs:coins'].map(held)).toEqual([1, 1, 0]);
        server().skills.setExp('herblore', exp);
        server().skills.setLevel('herblore', level);
    }, 180_000);

    it('has Kaqemeex and Sanfew’s lines for after', async () => {
        expect(await talkTo('Kaqemeex', ['Very well, thank you.'])).toContain('How is the Herblore going?');
        await goTo(BY_SANFEW);
        expect(await talkTo('Sanfew', ['Have you any more work for me, to help reclaim the circle?'])).toContain(
            "Well, not right now I don't think young 'un.",
        );
    }, 180_000);
});
