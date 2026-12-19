import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * Slayer, played: Duradel will not give a task below combat level 100; Turael gives one by weight, with an enchanted
 * gem; a kill of what the task counts lowers it and gives Slayer experience of the monster's hitpoints, the last says
 * it is done; the gem tells how many are left.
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
    const self = () => scene.world.findPlayer(scene.username)!;
    const task = () => self().savedMetadata.slayerTask as { task: string; remaining: number; master: string } | undefined;
    const messages = async () => (await player.look()).chat.map(line => line.text);

    const askForTask = async (master: string, expected: string) => {
        await player.click(master, 'Talk-to');
        await chat.until("'Ello, and what are you after, then?");
        await chat.click('Click here to continue');
        await chat.until('I need another assignment.');
        await chat.click('I need another assignment.');
        await chat.until('Click here to continue');
        await chat.click('Click here to continue');
        return chat.until(expected);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: AT, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
        turael = `npc:${(await scene.spawnNpc('rs:turael', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })).worldIndex}`;
        duradel = `npc:${(await scene.spawnNpc('rs:duradel', { x: AT.x - 1, y: AT.y }, 'EAST', { respawn: false })).worldIndex}`;
        for (const x of [AT.x - 1, AT.x + 1]) {
            goblins.push(`npc:${(await scene.spawnNpc('rs:goblin', { x, y: AT.y + 3 }, 'SOUTH', { respawn: false })).worldIndex}`);
        }
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused a task by Duradel below combat level 100', async () => {
        expect(await askForTask(duradel, 'You need a combat level of at least 100 to receive tasks from me.')).toBeDefined();
        await chat.click('Click here to continue');
        expect(task()).toBeUndefined();
    });

    it('is given a task by Turael, and an enchanted gem', async () => {
        const shown = await askForTask(turael, 'Your new task is to kill');
        expect(shown.join(' ')).toMatch(/Excellent, you're doing great\. Your new task is to kill \d+ [a-z ]+\./);
        expect(task()).toMatchObject({ master: 'turael' });
        await chat.click('Click here to continue');
        await chat.until("You'll also need this enchanted gem");
        await chat.click('Click here to continue');
        await time.advance(1);
        expect(self().inventory.has(findItem('rs:enchanted_gem')!.gameId)).toBe(true);
    });

    it('counts kills of what the task counts, with Slayer experience of their hitpoints, and says when it is done', async () => {
        self().savedMetadata.slayerTask = { task: 'goblins', remaining: 2, master: 'turael' };
        for (const goblin of goblins) {
            const before = self().skills.get(Skill.SLAYER).exp;
            await player.click(goblin, 'Attack');
            for (let tick = 0; tick < 40 && self().skills.get(Skill.SLAYER).exp === before; tick++) {
                await time.advance(1);
            }
            expect(self().skills.get(Skill.SLAYER).exp - before).toBe(5);
            await time.advance(3);
        }
        expect(task()?.remaining).toBe(0);
        expect(await messages()).toContain("You've completed your task; return to a Slayer master.");
    });

    const gem = async (option: string, expected: string) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(findItem('rs:enchanted_gem')!.gameId)}`, 'Activate');
        await chat.until('Hello there, what can I help you with?');
        await chat.click('Click here to continue');
        await chat.until(option);
        await chat.click(option);
        const shown = await chat.until(expected);
        await chat.click('Click here to continue');
        return shown;
    };

    it('tells from the gem how many are left, and gives a tip', async () => {
        self().savedMetadata.slayerTask = { task: 'goblins', remaining: 7, master: 'turael' };
        expect(await gem('How am I doing so far?', "You're assigned to kill goblins; only 7 more to go.")).toBeDefined();
        expect(await gem('Got any tips for me?', 'Goblins are mostly just annoying')).toBeDefined();
    });

    it("gets an easier task from Turael in place of another master's he never sets, once", async () => {
        self().savedMetadata.slayerTask = { task: 'aberrant_spectres', remaining: 90, master: 'vannaka' };
        expect(await askForTask(turael, "I'll give you something easier")).toBeDefined();
        await chat.click('Click here to continue');
        expect(task()).toMatchObject({ master: 'turael', swapped: true });
        expect(task()?.task).not.toBe('aberrant_spectres');
    });

    it("opens the masters' Slayer equipment shop on Trade", async () => {
        await player.click(turael, 'Trade');
        for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.screen; tick++) {
            await time.advance(1);
        }
        const shop = ((await player.interfaces()).widgets.screen ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text);
        expect(shop).toContain('Slayer Equipment');
    });
});
