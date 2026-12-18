import { findItem } from '@engine/config/config-handler';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * The Restless Ghost played through the client, the 2006 rework: Father Aereck, Father Urhney's amulet worn, the coffin
 * opened and the ghost understood, a relog, the skull taken off the altar (its skeleton waking), the skull back in the
 * coffin. The coffin, altar and corner skeleton show the quest's stage through varp 728.
 */
describe('The Restless Ghost', () => {
    const SEED = 67;
    const QUEST = 'rs:the_restless_ghost';
    const INVENTORY_TAB = 3;
    const BESIDE_AERECK = { x: 3243, y: 3207, level: 0 };
    const IN_URHNEYS_SHACK = { x: 3148, y: 3175, level: 0 };
    const BY_THE_COFFIN = { x: 3250, y: 3195, level: 0 };
    const BY_THE_ALTAR = { x: 3121, y: 9567, level: 0 };
    const QUEST_VARP = 728;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const varbit = async (varbitId: number) => getVarbitMorphIndex(varbitId, { [QUEST_VARP]: (await player.varp(QUEST_VARP)).value });
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const entity = async (type: 'npc' | 'object', name: string, option?: string) =>
        (await player.look(6)).entities.find(
            seen => seen.type === type && seen.name === name && (!option || seen.options.includes(option)),
        )!;
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        await player.click((await entity('npc', name)).ref, 'Talk-to');
        return talkThrough(player, time, choices, 200);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_AERECK });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Father Aereck, who sends the player to Father Urhney', async () => {
        const said = await talkTo('Father Aereck', ["I'm looking for a quest!", 'Okay, let me help then.']);
        expect(said).toContain('He has a little shack in the far west of the swamps.');
        expect(stage()).toBe(1);
    }, 120_000);

    it('gets the amulet of ghostspeak from Father Urhney', async () => {
        await goTo(IN_URHNEYS_SHACK);
        const said = await talkTo('Father Urhney', ['Father Aereck sent me to talk to you.', "He's got a ghost haunting his graveyard."]);
        expect(said).toContain('Father Urhney hands you an amulet.');
        expect(stage()).toBe(2);
        expect(server().inventory.has(id('rs:ghostspeak_amulet'))).toBe(true);
    }, 120_000);

    it("hears the ghost's story once the amulet is worn and the coffin opened", async () => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:ghostspeak_amulet'))}`, 'Wear');
        await time.advance(2);
        await goTo(BY_THE_COFFIN);
        await player.click((await entity('object', 'Coffin', 'Open')).ref, 'Open');
        let opened: string[] = [];
        for (let tick = 0; tick < 5; tick++) {
            opened.push(...messages((await time.advance(1)).observations));
        }
        expect(opened).toContain('You open the coffin.');
        const said = await talkTo('Restless ghost', ['Yep, now tell me what the problem is.']);
        expect(said).toContain('I should think it is probably because a warlock has come along and stolen my skull.');
        expect(stage()).toBe(3);
        opened = [];
    }, 180_000);

    it('keeps the stage over a relog, the altar still holding its skull', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(3);
        expect(await varbit(2130)).toBe(0);
        expect(await varbit(2128)).toBe(0);
    }, 120_000);

    it('has the 2009 journal for the skull', async () => {
        const journal = await readJournal(player, time, 'The Restless Ghost');
        expect(journal.text).toContain("for the Ghost's Skull.");
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('takes the skull off the altar, which empties it and wakes the skeleton in the corner', async () => {
        await goTo(BY_THE_ALTAR);
        await player.click((await entity('object', 'Altar', 'Search')).ref, 'Search');
        const said: string[] = [];
        for (let tick = 0; tick < 5; tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        expect(said).toContain('The skeleton in the corner suddenly comes to life!');
        expect(stage()).toBe(4);
        expect(server().inventory.has(id('rs:ghosts_skull'))).toBe(true);
        expect(await varbit(2130)).toBe(1);
        expect(await varbit(2128)).toBe(1);
        expect((await player.look(6)).entities.some(seen => seen.type === 'npc' && seen.name === 'Skeleton')).toBe(true);
    }, 120_000);

    it('lays the ghost to rest with the skull in its coffin', async () => {
        await goTo(BY_THE_COFFIN);
        let coffin = await entity('object', 'Coffin', 'Search');
        if (!coffin.options.includes('Close')) {
            await player.click((await entity('object', 'Coffin', 'Open')).ref, 'Open');
            await time.advance(3);
            coffin = await entity('object', 'Coffin', 'Close');
        }
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:ghosts_skull'))}`, 'Use');
        await time.advance(1);
        const row = (await player.menuFor(coffin.ref)).menu.find(each => each.target.includes('Coffin') && each.option.startsWith('Use'))!;
        await player.click(coffin.ref, row.option);
        const said = await talkThrough(player, time, [], 60);
        await time.advance(2);
        expect(said).toContain('Release! Thank you stranger..');
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(await varbit(2129)).toBe(1);
    }, 180_000);
});
