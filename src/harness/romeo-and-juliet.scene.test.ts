import { findItem } from '@engine/config/config-handler';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import { filestore } from '@server/game/game-server';
import { Position } from '@engine/world/position';
import { JULIETS } from '@plugins/quests/romeo-and-juliet/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Romeo & Juliet played through the client, the 2006 rework: Romeo, Juliet's message, Romeo reading it, Father
 * Lawrence's plan, a relog, the Apothecary's potion from imp-dropped berries, Juliet drinking it on her balcony (the
 * first cutscene), and Romeo meeting Phillipa in the crypt (the second), after which the quest is complete.
 */
describe('Romeo & Juliet', () => {
    const SEED = 83;
    const QUEST = 'rs:romeo_and_juliet';
    const BESIDE_ROMEO = { x: 3211, y: 3422, level: 0 };
    const BESIDE_LAWRENCE = { x: 3254, y: 3477, level: 0 };
    const BESIDE_APOTHECARY = { x: 3195, y: 3406, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    /** Juliet's varbit (1838) as the client holds it: 1 hides the 2006 world's Juliet, 3323. */
    const JULIET_VARBIT = 1838;
    const julietHidden = async (): Promise<number> => {
        const varp = filestore.configStore.varbitStore.getVarbit(JULIET_VARBIT)!.index;
        return getVarbitMorphIndex(JULIET_VARBIT, { [varp]: (await player.varp(varp)).value });
    };
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    /** Next to where an NPC has wandered: Juliet's floor has rooms that a click from her spawn cannot reach. */
    const goToNpc = async (keys: string | string[]) => {
        const npc = scene.world.npcList.find(each => !!each && [keys].flat().includes(each.key))!;
        await goTo({ x: npc.position.x, y: npc.position.y, level: npc.position.level });
    };
    /**
     * Talks to an NPC in view and reads on through any cutscene the talk starts, until the player is free. The NPCs
     * here wander: while one stands at the edge of the view, out of the mouse's reach, the player waits a moment.
     */
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(8)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            if (npc && menu?.menu.some(row => row.option === 'Talk-to')) {
                await player.click(npc.ref, 'Talk-to');
                break;
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach.`);
            }
            await time.advance(2);
        }
        const said = [await talkThrough(player, time, choices, 200)];
        staged.clear();
        for (let round = 0; round < 200 && server().lock.has('cutscene'); round++) {
            said.push(await talkThrough(player, time, [], 4));
            const where = server().position;
            for (const seen of (await player.look(12)).entities) {
                const key = `${seen.type}:${seen.name}`;
                staged.set(key, [
                    ...(staged.get(key) ?? []),
                    { x: seen.at.x, y: seen.at.y, level: where.level, playerX: where.x, playerY: where.y },
                ]);
            }
        }
        await time.advance(2);
        return said.join(' ');
    };
    /**
     * Every place the client saw each NPC and object during a cutscene, and where the player stood then. A name may
     * be seen twice: the world's own Phillipa stands in Juliet's house beside the cutscene's.
     */
    const staged = new Map<string, { x: number; y: number; level: number; playerX: number; playerY: number }[]>();
    const seenAt = (key: string, at: { x: number; y: number; level: number }): boolean =>
        (staged.get(key) ?? []).some(seen => seen.x === at.x && seen.y === at.y && seen.level === at.level);

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_ROMEO });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Romeo, who wants Juliet found', async () => {
        const said = await talkTo('Romeo', ['Perhaps I could help to find her for you?', "Yes okay, I'll let her know.", 'Ok, thanks.']);
        expect(said).toContain('Oh great! And tell her that I want to kiss her a give.');
        expect(stage()).toBe(10);
    }, 120_000);

    it('gets a message from Juliet', async () => {
        await goToNpc(JULIETS);
        const said = await talkTo('Juliet');
        expect(said).toContain('Juliet gives you a message.');
        expect(stage()).toBe(20);
        expect(server().inventory.has(id('rs:message'))).toBe(true);
    }, 120_000);

    it('hands the message to Romeo, who sends the player to Father Lawrence', async () => {
        await goTo(BESIDE_ROMEO);
        const said = await talkTo('Romeo', ['Ok, thanks.']);
        expect(said).toContain("You hand over Juliet's message to Romeo.");
        expect(said).toContain(`that you sent ${scene.username} to look for me`);
        expect(stage()).toBe(30);
        expect(server().inventory.has(id('rs:message'))).toBe(false);
    }, 180_000);

    it('hears Father Lawrence’s plan', async () => {
        await goTo(BESIDE_LAWRENCE);
        const said = await talkTo('Father Lawrence');
        expect(said).toContain("you'll need a 'Cadava' potion.");
        expect(stage()).toBe(40);
    }, 120_000);

    it('keeps the stage over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(40);
    }, 120_000);

    it('has the Apothecary make the potion from cadava berries', async () => {
        await goTo(BESIDE_APOTHECARY);
        expect(await talkTo('Apothecary')).toContain('I have all that, but I need some Cadava berries.');
        expect(stage()).toBe(50);
        server().giveItem(id('rs:cadava_berries'));
        await time.advance(1);
        const said = await talkTo('Apothecary');
        expect(said).toContain('The Apothecary gives you a Cadava potion.');
        expect(server().inventory.has(id('rs:cadava_berries'))).toBe(false);
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(true);
    }, 120_000);

    it('shows the potion in the journal', async () => {
        const journal = await readJournal(player, time, 'Romeo & Juliet');
        expect(journal.text).toContain('I found Father Lawrence and he suggested the use of a potion');
        expect(journal.clipped).toEqual([]);
        // The whole story is longer than the page: the last line, below it, scrolls into view
        const last = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.text?.endsWith('to Juliet.'));
        expect(last).toBeDefined();
        await player.scroll(last!.ref);
        await time.advance(1);
        const shown = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.ref === last!.ref)!;
        expect(shown.visible).toBe(true);
        expect(shown.textWidth!).toBeLessThanOrEqual(shown.width);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('gives Juliet the potion, which she drinks on her balcony', async () => {
        await goToNpc(JULIETS);
        const said = await talkTo('Juliet');
        expect(said).toContain('You pass the suspicious potion to Juliet.');
        expect(said).toContain('Right...bottoms up!');
        expect(said).toContain('OH NO...JULIET HAS...DIED?');
        expect(said).toContain('Poor Juliet...make preparations for her body to be placed in the Crypt...');
        expect(server().lock.has('cutscene')).toBe(false);
        expect(stage()).toBe(60);
        // The 2006 world's Juliet (3323) is gone from her house for this player while she lies in the crypt
        expect(await julietHidden()).toBe(1);
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(false);
        expect(server().position.level).toBe(1);
        // Draul came through the balcony door the cutscene took away, to the tile north of the player
        expect(seenAt('npc:Draul Leptoc', { x: 3166, y: 3432, level: 1 })).toBe(true);
        expect(seenAt('npc:Phillipa', { x: 3165, y: 3430, level: 1 })).toBe(true);
    }, 240_000);

    it('takes Romeo to the crypt, where he meets Phillipa, and completes the quest', async () => {
        await goTo(BESIDE_ROMEO);
        const said = await talkTo('Romeo');
        expect(said).toContain("Romeo, it's all set.");
        expect(said).toContain("Hi Romeo...I'm Phillipa!");
        expect(said).toContain("Who's Juliet?");
        await time.advance(3);
        // The crypt is the cutscene's own map, with Juliet lying on her tomb as scenery
        expect(seenAt('object:Juliet', { x: 2322, y: 4642, level: 0 })).toBe(true);
        expect(staged.has('npc:Phillipa')).toBe(true);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(await julietHidden()).toBe(0);
        expect(server().position.distanceBetween(new Position(BESIDE_ROMEO.x, BESIDE_ROMEO.y, 0))).toBeLessThan(10);
    }, 240_000);
});
