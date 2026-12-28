import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * Slayer, played: Duradel refuses a weak newcomer and names a master who would take them; Turael teaches them, sets a
 * first task and gives the gem; the task counts kills and ends with its message and jingle; the gem reaches the master
 * best for the player and answers one question after another; Turael offers an easier task and takes no for an answer.
 */
describe('Slayer masters and tasks', () => {
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let turael: string;
    let duradel: string;
    const goblins: string[] = [];
    const jingles: { key: unknown; tick: number }[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const task = () => self().savedMetadata.slayerTask as { task: string; remaining: number; master: string } | undefined;
    const setTask = (value: { task: string; remaining: number; master: string } | undefined) => {
        self().savedMetadata.slayerTask = value;
    };
    const messages = async () => (await player.look()).chat.map(line => line.text);
    const gemId = () => findItem('rs:enchanted_gem')!.gameId;

    /** Talks to a master through the choices given, and returns all that was said. */
    const talk = async (master: string, choices: string[]): Promise<string> => {
        await player.click(master, 'Talk-to');
        return (await chat.through(choices, 120)).join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        // Combat level 69: Vannaka's pupil, one short of Chaeldar's
        scene.placePlayer({ at: AT, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
        turael = `npc:${(await scene.spawnNpc('rs:turael', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })).worldIndex}`;
        duradel = `npc:${(await scene.spawnNpc('rs:duradel', { x: AT.x - 1, y: AT.y }, 'EAST', { respawn: false })).worldIndex}`;
        for (const x of [AT.x - 1, AT.x + 1]) {
            goblins.push(`npc:${(await scene.spawnNpc('rs:goblin', { x, y: AT.y + 3 }, 'SOUTH', { respawn: false })).worldIndex}`);
        }
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        const music = self().music;
        const jingle = music.jingle.bind(music);
        music.jingle = ((key: Parameters<typeof music.jingle>[0], ...rest: unknown[]) => {
            jingles.push({ key, tick: scene.world.currentTick });
            return (jingle as (...args: unknown[]) => unknown)(key, ...rest);
        }) as typeof music.jingle;
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is told by Duradel who would teach a newcomer of combat level 69', async () => {
        const said = await talk(duradel, ['Who are you?', 'Never heard of you...', 'Wow, can you teach me?']);
        expect(said).toContain("That's because my foe never lives to tell of me. We slayers are a dangerous bunch.");
        expect(said).toContain(
            "Sorry, but you're not strong enough to be taught by me. Your best trainer would be Vannaka under Edgeville.",
        );
        expect(task()).toBeUndefined();
    });

    it('is taught by Turael: a first task, the enchanted gem and a tip', async () => {
        const said = await talk(turael, ['Who are you?', "What's a slayer?", 'Wow, can you teach me?', 'Got any tips for me?']);
        expect(said).toContain("'Ello, and what are you after then?");
        expect(said).toMatch(/We'll start you off hunting [a-z ]+, you'll need to kill \d+ of them\./);
        expect(said).toContain("Don't worry if you lose it, you can buy another from any Slayer Master.");
        expect(said).toContain('Great, thanks!');
        expect(task()).toMatchObject({ master: 'turael' });
        expect(self().inventory.has(gemId())).toBe(true);
    });

    it('is given no other task while one of his runs, and no second gem', async () => {
        const before = { ...task()! };
        setTask({ task: 'goblins', remaining: 2, master: 'vannaka' });
        const said = await talk(turael, ['I need another assignment.']);
        expect(said).toContain("You're still hunting goblins; come back when you've finished your task.");
        expect(task()).toEqual({ task: 'goblins', remaining: 2, master: 'vannaka' });
        setTask(before);
    });

    it('counts kills with Slayer experience of their hitpoints, and ends the task with its message and jingle', async () => {
        setTask({ task: 'goblins', remaining: 2, master: 'turael' });
        jingles.length = 0;
        let died = -1;
        for (const goblin of goblins) {
            const actor = scene.world.npcList[Number(goblin.split(':')[1])]!;
            const animate = actor.playAnimation.bind(actor);
            actor.playAnimation = animation => {
                // Its last animation is the death's
                died = scene.world.currentTick;
                animate(animation);
            };
            const before = self().skills.get(Skill.SLAYER).exp;
            await player.click(goblin, 'Attack');
            for (let tick = 0; tick < 40 && self().skills.get(Skill.SLAYER).exp === before; tick++) {
                await time.advance(1);
            }
            expect(self().skills.get(Skill.SLAYER).exp - before).toBe(5);
            await time.advance(3);
        }
        expect(task()?.remaining).toBe(0);
        expect(await messages()).toContain("You've completed your task, return to a Slayer Master.");
        // In the tick the death begins (recorded, OSRS 1445), not when the goblin is gone
        expect(jingles).toEqual([{ key: 'rs:advance_slayer', tick: died }]);
    });

    it("tells after a level what it opens, with the monster's picture", async () => {
        const slayer = self().skills;
        slayer.addExp(Skill.SLAYER, slayer.getExpForLevel(5) - slayer.get(Skill.SLAYER).exp);
        // The client keeps a level's box in a slot of its own, not the conversations'
        const box = async () => ((await player.interfaces()).widgets.dialogue ?? []).filter(widget => widget.visible);
        for (let tick = 0; tick < 6 && (await box()).length === 0; tick++) {
            await time.advance(1);
        }
        const shown = await box();
        expect(shown.map(widget => widget.text)).toContain('Your slayer level is now 5.');
        expect(jingles.at(-1)?.key).toBe('rs:advance_slayer2');
        await player.click(shown.find(widget => widget.text === 'Click here to continue')!.ref);
        expect(await chat.through([])).toContain('You can now kill Crawling Hands!');
        expect(await box()).toEqual([]);
    });

    it('is pointed by Turael to a better master, and may take a task from him all the same', async () => {
        const said = await talk(turael, ['I need another assignment.', "Oh okay then, I'll go talk to Vannaka."]);
        expect(said).toContain("You're actually very strong, are you sure you don't want Vannaka under Edgeville to assign you a task?");
        expect(task()?.remaining).toBe(0);

        const stayed = await talk(turael, ['I need another assignment.', "No that's okay, I'll take a task from you.", 'Okay, great!']);
        expect(stayed).toMatch(/Excellent, you're doing great\. Your new task is to kill \d+ [A-Z][A-Za-z ]+\./);
        expect(stayed).toContain("Good luck! Don't forget to come back when you need a new assignment.");
        expect(task()!.remaining).toBeGreaterThan(0);
    });

    it('reaches the best master by the gem, not the one who set the task, and asks one thing after another', async () => {
        setTask({ task: 'cave_slime', remaining: 7, master: 'turael' });
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gemId())}`, 'Activate');
        const said = (
            await chat.through(['How am I doing so far?', 'Who are you?', 'Where are you?', 'Got any tips for me?', "That's all thanks."])
        ).join(' ');
        expect(said).toContain(`Hello there ${self().username}, what can I help you with?`);
        expect(said).toContain("You're currently assigned to kill cave slimes; only 7 more to go.");
        expect(said).toContain("My name is Vannaka; I'm a Slayer Master.");
        expect(said).toContain("You'll find me under Edgeville. I'll be here when you need a new task.");
        expect(said).toContain('Cave Slimes are the lesser cousins of Jellies');
    });

    it("keeps another master's task unless the player takes Turael's easier one", async () => {
        const hard = { task: 'aberrant_spectres', remaining: 90, master: 'vannaka' };
        setTask({ ...hard });
        const said = await talk(turael, ['I need another assignment.', 'No, thanks.']);
        expect(said).toContain("You're still hunting aberrant specters, although it's a tougher assignment than I'd normally give...");
        expect(task()).toEqual(hard);

        const taken = await talk(turael, ['I need another assignment.', 'Yes, please.', 'Okay, great!']);
        expect(taken).toMatch(/Your new task is to kill \d+ [A-Z]/);
        expect(taken).not.toContain('Excellent');
        expect(task()).toMatchObject({ master: 'turael' });
        expect(task()?.task).not.toBe('aberrant_spectres');
    });

    it.each([
        ['stand nowhere', 'jungle_horrors'],
        ['nobody can get to', 'dust_devils'],
    ])('gives another to a player left with one whose monsters %s', async (_where, stuckWith) => {
        setTask({ task: stuckWith, remaining: 12, master: 'turael' });
        // As if they had none, so he first names the master who suits them better
        const said = await talk(turael, ['I need another assignment.', "No that's okay, I'll take a task from you.", 'Okay, great!']);
        expect(said).toMatch(/[Yy]our new task is to kill \d+ [A-Z]/);
        expect(said).not.toContain('still hunting');
        expect(task()).toMatchObject({ master: 'turael' });
        expect(task()?.task).not.toBe(stuckWith);
    });

    it("opens the masters' Slayer equipment shop after a word on it, and on Trade", async () => {
        const shopTitle = async () => {
            for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.screen; tick++) {
                await time.advance(1);
            }
            return ((await player.interfaces()).widgets.screen ?? [])
                .filter(widget => widget.visible && widget.text)
                .map(widget => widget.text);
        };
        expect(await talk(turael, ['Do you have anything for trade?'])).toContain(
            'I have a wide selection of Slayer equipment; take a look!',
        );
        expect(await shopTitle()).toContain('Slayer Equipment');
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        await player.click(turael, 'Trade');
        expect(await shopTitle()).toContain('Slayer Equipment');
    });
});
