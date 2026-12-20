import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Black Knights' Fortress played through the client: Sir Amik turning away a player of 11 quest points and giving the
 * quest at 12, the guard at the entrance with and without the uniform, the secret wall and the ladders up and down to
 * the knights' hall, the knights setting on the player at its door, the grill and the witch's plan, a relog, the
 * meeting the guard warns of, the ladder up to the second secret wall, the wrong cabbage and the right one down the
 * hole, the way out down into the meeting, and Sir Amik's 2500 coins.
 */
describe("Black Knights' Fortress", () => {
    const SEED = 119;
    const QUEST = 'rs:black_knights_fortress';
    const INVENTORY_TAB = 3;
    /** Sir Amik's room upstairs in Falador's castle. */
    const BY_AMIK = { x: 2958, y: 3337, level: 2 };
    /** South of the guards' entrance, outside the fortress. */
    const OUTSIDE_ENTRANCE = { x: 3016, y: 3511, level: 0 };
    /** In the guards' hall, west of the door to the knights' meeting. */
    const BY_MEETING_DOOR = { x: 3018, y: 3515, level: 0 };
    /** Quests worth 11 quest points; Sheep Shearer's one more makes 12. */
    const ELEVEN_POINTS = {
        'rs:vampire_slayer': 'complete',
        'rs:prince_ali_rescue': 'complete',
        'rs:ernest_the_chicken': 'complete',
        'rs:dorics_quest': 'complete',
    } as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => quest().progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => `${server().position.x},${server().position.y},${server().position.level}`;
    const said = (observations: Observation[]) => ({
        messages: observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message)),
        shouts: observations
            .filter(observation => observation.type === 'npc.chat')
            .map(observation => String((observation as { text?: unknown }).text)),
    });
    /** What the chatbox and the NPCs around said over some ticks. */
    const over = async (ticks: number) => {
        const heard = { messages: [] as string[], shouts: [] as string[] };
        for (let tick = 0; tick < ticks; tick++) {
            const { messages, shouts } = said((await time.advance(1)).observations);
            heard.messages.push(...messages);
            heard.shouts.push(...shouts);
        }
        return heard;
    };
    /**
     * What the chatbox and the NPCs around said while `play` ran, every tick it advanced heard (a conversation's
     * ticks too).
     */
    const hearing = async <T>(play: () => Promise<T>): Promise<{ result: T; messages: string[]; shouts: string[] }> => {
        const heard = { messages: [] as string[], shouts: [] as string[] };
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const advanced = await advance(ticks);
            const { messages, shouts } = said(advanced.observations);
            heard.messages.push(...messages);
            heard.shouts.push(...shouts);
            return advanced;
        };
        try {
            return { result: await play(), ...heard };
        } finally {
            time.advance = advance;
        }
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
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(name, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const lines = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return lines;
    };
    /** The loc at a tile, as the client sees it. */
    const loc = async (name: string, tile: { x: number; y: number }) => {
        const found = (await player.look(15)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === tile.x && seen.at.y === tile.y,
        );
        if (!found) {
            throw new Error(`No ${name} at ${tile.x},${tile.y} in view from ${at()}.`);
        }
        return found.ref;
    };
    /** Clicks an option on a loc and waits for the player to get there and use it. */
    const operate = async (name: string, tile: { x: number; y: number }, option: string, ticks = 8) => {
        await clickInView(player, time, await loc(name, tile), option);
        return over(ticks);
    };
    /** Clicks an option on a loc that opens a conversation, and plays it through. */
    const operateTalking = async (name: string, tile: { x: number; y: number }, option: string, choices: string[] = []) => {
        await clickInView(player, time, await loc(name, tile), option);
        const lines = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return lines;
    };
    const wear = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Wear');
        await time.advance(2);
    };
    /** An inventory item used on a loc, as a player picks Use and then the loc. */
    const useOn = async (key: string, name: string, tile: { x: number; y: number }) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
        const ref = await loc(name, tile);
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };
    const journal = async (): Promise<{ text: string; clipped: string[] }> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const read = await readJournal(player, time, "Black Knights' Fortress");
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return read;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_AMIK,
            // The fortress's Black Knights set on the player; this one shrugs them off and does not stop to fight back
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            quests: ELEVEN_POINTS,
            inventory: [
                id('rs:bronze_med_helm'),
                id('rs:iron_chainbody'),
                id('rs:cabbage'),
                id('rs:cabbage:1967'),
                { itemId: id('rs:coins'), amount: 100 },
            ],
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is turned down by Sir Amik with 11 quest points, the journal asking for 12', async () => {
        expect(server().getQuestPoints()).toBe(11);
        expect((await journal()).text).toContain('I need a total of at least');
        const { result: lines, messages } = await hearing(() => talkTo('Sir Amik Varze', ['I seek a quest!']));
        expect(lines).toContain('I am the leader of the White Knights of Falador.');
        expect(lines).toContain("I couldn't possibly let an unexperienced quester like yourself go.");
        expect(messages).toContain('You need at least 12 quest points before you may attempt this quest.');
        expect(stage()).toBe(0);
    }, 180_000);

    it('is given the quest at 12 quest points, even by a coward', async () => {
        const sheep = server().getQuest('rs:sheep_shearer');
        sheep.progress = 'complete';
        sheep.complete = true;
        expect(server().getQuestPoints()).toBe(12);
        const read = await journal();
        expect(read.text).toContain('I have a total of at least 12 Quest Points');
        expect(read.clipped).toEqual([]);

        const lines = await talkTo('Sir Amik Varze', [
            'I seek a quest!',
            'I go and cower in a corner at the first sign of danger!',
            "Oh, I suppose I'll give it a go then.",
        ]);
        expect(lines).toContain('Spy work does involve a little hiding in corners I suppose.');
        expect(lines).toContain('But they claim to have a powerful new secret weapon.');
        expect(lines).toContain("Ok, I'll give it a try.");
        expect(stage()).toBe(1);
        expect((await journal()).text).toContain('which is located on');
        expect(await talkTo('Sir Amik Varze')).toContain("I haven't managed to find what the secret weapon is yet.");
    }, 180_000);

    it('is kept out by the guard without the uniform', async () => {
        await goTo(OUTSIDE_ENTRANCE);
        expect(await talkTo('Fortress Guard')).toContain('Get lost. This is private property.');
        const lines = await operateTalking('Sturdy door', { x: 3016, y: 3514 }, 'Open', [
            'Yes, but I work here!',
            'So what is this uniform?',
        ]);
        expect(lines).toContain("Hey, you can't come in here!");
        expect(lines).toContain("It's iron chain mail and a medium bronze helmet.");
        expect(server().position.y).toBeLessThan(3515);
    }, 180_000);

    it('walks in dressed as a guard, and pushes the secret wall', async () => {
        await wear('rs:bronze_med_helm');
        await wear('rs:iron_chainbody');
        expect(await talkTo('Fortress Guard')).toContain('Hey! Get back on duty!');
        await operate('Sturdy door', { x: 3016, y: 3514 }, 'Open');
        expect(at()).toBe('3016,3515,0');
        const { messages } = await operate('Wall', { x: 3016, y: 3517 }, 'Push');
        expect(messages).toContain('You push against the wall. You find a secret passage.');
        expect(at()).toBe('3016,3517,0');
    }, 180_000);

    it('climbs through the fortress to the knights’ hall, whose knights set on the player at its door', async () => {
        await operate('Ladder', { x: 3015, y: 3519 }, 'Climb-up');
        expect(server().position.level).toBe(1);
        await operate('Ladder', { x: 3016, y: 3519 }, 'Climb-up');
        expect(server().position.level).toBe(2);
        await operate('Ladder', { x: 3017, y: 3516 }, 'Climb-down');
        expect(at()).toMatch(/,1$/);
        await operate('Door', { x: 3019, y: 3515 }, 'Open');
        await operate('Ladder', { x: 3023, y: 3513 }, 'Climb-up');
        expect(server().position.level).toBe(2);
        await operate('Ladder', { x: 3025, y: 3513 }, 'Climb-down');
        expect(at()).toBe('3025,3514,1');
        const { shouts } = await operate('Sturdy door', { x: 3025, y: 3511 }, 'Open');
        expect(at()).toBe('3025,3511,1');
        expect(shouts).toContain('Die intruder!!!');
    }, 240_000);

    it('overhears the witch’s plan at the grill', async () => {
        await operate('Ladder', { x: 3021, y: 3510 }, 'Climb-down');
        expect(server().position.level).toBe(0);
        const lines = await operateTalking('Grill', { x: 3026, y: 3507 }, 'Listen-at');
        expect(lines).toContain("So, how's the secret weapon coming along?");
        expect(lines).toContain('Grown by my cousin Helda who lives in Draynor Manor.');
        expect(lines).toContain('THAT would ENTIRELY wreck the potion!');
        expect(lines).toContain('Yes mithreth.');
        expect(stage()).toBe(2);
        expect((await operate('Grill', { x: 3026, y: 3507 }, 'Listen-at', 3)).messages).toContain("I can't hear much right now.");
    }, 180_000);

    it('keeps the stage over a relog, with the journal for it', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(2);
        const read = await journal();
        expect(read.text).toContain('I sneaked inside disguised as a Guard.');
        expect(read.text).toContain('destroyed with a normal');
        expect(read.clipped).toEqual([]);
    }, 120_000);

    it('is warned off the knights’ meeting, goes in anyway, and climbs to the second secret wall', async () => {
        await goTo(BY_MEETING_DOOR);
        await clickInView(player, time, await loc('Door', { x: 3020, y: 3515 }), 'Open');
        const { result: lines, shouts } = await hearing(() => talkThrough(player, time, ["I don't care. I'm going in anyway."], 120));
        expect(lines).toContain("They said they'd kill anyone who went in there!");
        expect(at()).toBe('3020,3515,0');
        expect(shouts).toContain('Die intruder!!!');

        await operate('Ladder', { x: 3022, y: 3518 }, 'Climb-up');
        expect(server().position.level).toBe(1);
        // Along the passage from the ladder to the wall's far end
        await operate('Wall', { x: 3030, y: 3510 }, 'Push', 20);
        expect(at()).toBe('3030,3509,1');
    }, 180_000);

    it('will not drop the Draynor Manor cabbage, and spoils the potion with an ordinary one', async () => {
        await useOn('rs:cabbage:1967', 'Hole', { x: 3031, y: 3507 });
        const wrong = await over(10);
        expect(wrong.messages).toEqual(
            expect.arrayContaining(['This is the wrong sort of cabbage!', 'You are meant to be hindering the witch.', 'Not helping her.']),
        );
        expect([held('rs:cabbage:1967'), stage()]).toEqual([1, 2]);

        await useOn('rs:cabbage', 'Hole', { x: 3031, y: 3507 });
        const heard = await over(14);
        expect(heard.messages).toEqual(
            expect.arrayContaining([
                'You drop a cabbage down the hole.',
                'The cabbage lands in the cauldron below.',
                'The mixture in the cauldron starts to froth and bubble.',
                'You hear the witch groan in dismay.',
            ]),
        );
        expect(await talkThrough(player, time, [], 40)).toContain("Right I think that's successfully sabotaged the secret weapon.");
        expect([held('rs:cabbage'), stage()]).toEqual([0, 3]);
        expect((await journal()).text).toContain("Now that I have sabotaged the witch's potion, I can claim my");
    }, 180_000);

    it('leaves through the wall and down the ladder into the meeting, where the knights set on the player', async () => {
        await operate('Wall', { x: 3030, y: 3510 }, 'Push');
        expect(at()).toBe('3030,3510,1');
        // Back along the passage to the ladder
        const { shouts } = await operate('Ladder', { x: 3022, y: 3518 }, 'Climb-down', 24);
        expect(at()).toMatch(/^30\d\d,35\d\d,0$/);
        expect(shouts).toContain('Die intruder!!!');
    }, 180_000);

    it('takes the 2500 coins from Sir Amik and completes the quest', async () => {
        await goTo(BY_AMIK);
        const coins = held('rs:coins');
        const { result: lines, messages } = await hearing(() => talkTo('Sir Amik Varze'));
        expect(lines).toContain("I have ruined the Black Knight's invincibility potion.");
        expect(messages).toContain('Sir Amik hands you 2500 coins.');
        expect(lines).toContain('You said you were going to pay me.');
        expect(quest()).toMatchObject({ progress: 'complete', complete: true });
        expect(held('rs:coins') - coins).toBe(2500);
        expect(server().getQuestPoints()).toBe(15);
        const read = await journal();
        expect(read.text).toContain('then claimed my reward for a job well done.');
        expect(read.text).toContain('QUEST COMPLETE!');
        expect(read.text).toContain('2500gp');
        expect(await talkTo('Sir Amik Varze')).toContain('Hello, friend!');
    }, 180_000);
});
