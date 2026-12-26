import { gameId } from '@engine/config/item-keys';
import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's Survival Expert, played through (plans: review/tutorial-island.md C5 to C7): the backpack and stats
 * tabs taught one by one, a tree felled, a fire lit, the first shrimp burnt and the second cooked, and her gate, shut
 * until it is all done.
 */
const INVENTORY = 3;
const SKILLS = 1;
const PROGRESS_VARP = 406;

describe('Tutorial Island: the Survival Expert', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(key);
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text)
            .join(' ');
    const tabs = async () => (await player.interfaces()).interfaces.tabs;
    const until = async (done: () => boolean, ticks = 60): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const find = async (name: string, near?: { x: number; y: number }) => {
        const all = (await player.look(16)).entities.filter(entity => entity.name === name);
        const to = near ?? self().position;
        return all.sort((a, b) => Math.hypot(a.at.x - to.x, a.at.y - to.y) - Math.hypot(b.at.x - to.x, b.at.y - to.y))[0];
    };
    const talk = async (): Promise<string> => {
        await clickInView(player, time, (await find('Survival Expert')).ref, 'Talk-to');
        return talkThrough(player, time, [], 60);
    };
    const chop = async (): Promise<string> => {
        const before = held('rs:logs:2511');
        await clickInView(player, time, (await find('Tree', { x: 3100, y: 3095 })).ref, 'Chop down');
        await until(() => held('rs:logs:2511') > before);
        return talkThrough(player, time, [], 6);
    };
    /** The item in hand on something: the client's row reads "Use Tinderbox with". */
    const use = async (ref: string): Promise<void> => {
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };
    const light = async (): Promise<void> => {
        await player.openTab(INVENTORY);
        await time.advance(1);
        const slot = (key: string) => `item:${self().inventory.findIndex(key)}`;
        await player.click(slot('rs:tinderbox'), 'Use');
        await use(slot('rs:logs:2511'));
        await time.advance(10);
    };
    const fish = async (): Promise<void> => {
        const before = held('rs:raw_shrimps');
        await clickInView(player, time, (await find('Fishing spot', { x: 3101, y: 3092 })).ref, 'Net');
        await until(() => held('rs:raw_shrimps') > before);
    };
    const cook = async (): Promise<void> => {
        await player.openTab(INVENTORY);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex('rs:raw_shrimps')}`, 'Use');
        await use((await find('Fire')).ref);
        await until(() => held('rs:raw_shrimps') === 0);
        await time.advance(1);
    };

    /** How many of the progress bar's segments the client shows lit: the nth is once the varp is past n. */
    const progress = async (): Promise<number> => (await player.varp(PROGRESS_VARP)).value - 1;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3102, y: 3097 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.movingAround);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('gives an axe and a tinderbox, and teaches the backpack', async () => {
        expect((await tabs())[INVENTORY]).toBe(-1);
        const said = await talk();
        expect(said).toContain('My name is Brynna.');
        expect(said).toContain('The Survival Guide gives you a');
        expect((await tabs())[INVENTORY]).not.toBe(-1);
        expect(await instructions()).toContain('Click on the flashing backpack icon');
        await player.openTab(INVENTORY);
        // The client tells of the click as it redraws the tabs, a tick or two on
        await time.advance(4);
        expect([held('rs:bronze_axe'), held('rs:tinderbox')]).toEqual([1, 1]);
        expect(await instructions()).toContain('Cut down a tree');
        expect(await progress()).toBe(1);
    });

    it('has the player fell a tree and light a fire, and teaches the stats', async () => {
        const messages: string[] = [];
        const packets = self().outgoingPackets;
        const send = packets.chatboxMessage.bind(packets);
        packets.chatboxMessage = (message: string) => {
            messages.push(message);
            send(message);
        };
        expect(await chop()).toContain('You get some logs.');
        // The island's own woodcutting alone, not the rest of the world's beside it
        expect(messages).toEqual([]);
        expect(await instructions()).toContain('Making a fire');
        await light();
        expect((await find('Fire')).id).toBe(3038);
        expect((await tabs())[SKILLS]).not.toBe(-1);
        expect(await instructions()).toContain('You gained some experience.');
        await player.openTab(SKILLS);
        // The client tells of the click as it redraws the tabs, a tick or two on
        await time.advance(4);
        expect(await instructions()).toContain('Your skill stats.');
        expect([self().skills.woodcutting.exp, self().skills.firemaking.exp].every(exp => exp > 0)).toBe(true);
    });

    it('gives a net; the first shrimp burns and the second does not', async () => {
        expect(await talk()).toContain('Well done! Next we need to get some food in our bellies.');
        expect(await instructions()).toContain('Catch some Shrimp.');
        expect(await progress()).toBe(2);
        await fish();
        expect(await instructions()).toContain('Cooking your shrimp.');
        await chop();
        await light();
        expect(await instructions()).toContain('Now right click on the shrimp');
        await cook();
        expect([held('rs:burnt_shrimp'), held('rs:shrimps')]).toEqual([1, 0]);
        expect(await instructions()).toContain('You have just burnt your first shrimp.');
        await fish();
        await cook();
        expect([held('rs:burnt_shrimp'), held('rs:shrimps')]).toEqual([1, 1]);
        expect(await instructions()).toContain("Well done, you've just cooked your first RuneScape meal.");
    });

    it('lights logs that were dropped, by their own option, and by the tinderbox', async () => {
        const lie = async () => (await player.look(4)).groundItems.find(({ id }) => id === gameId('rs:logs:2511'));
        for (const lights of [
            async (ref: string) => player.click(ref, 'Light'),
            async (ref: string) => {
                await player.click(`item:${self().inventory.findIndex('rs:tinderbox')}`, 'Use');
                await use(ref);
            },
        ]) {
            await chop();
            await player.openTab(INVENTORY);
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex('rs:logs:2511')}`, 'Drop');
            await time.advance(2);
            const experience = self().skills.firemaking.exp;
            const [{ x, y }, logs] = [self().position.copy(), (await lie())!];
            await lights(logs.ref);
            await time.advance(12);
            expect(await lie()).toBeUndefined();
            expect((await find('Fire', { x, y })).at).toMatchObject({ x, y });
            expect(self().skills.firemaking.exp).toBeGreaterThan(experience);
        }
    });

    it('answers what the player would hear again', async () => {
        await clickInView(player, time, (await find('Survival Expert')).ref, 'Talk-to');
        const said = await talkThrough(player, time, ['Cooking.', 'Nothing, thanks.'], 80);
        expect(said).toContain('Yes, the most basic of survival techniques.');
        expect(said).toContain('What would you like to hear more about?');
    });

    it('opens her gate only now', async () => {
        const gate = async () => clickInView(player, time, (await find('Gate', { x: 3089, y: 3092 })).ref, 'Open');
        goToTutorialStep(self(), Step.catchShrimp);
        self().teleport(self().position.copy().setX(3092).setY(3092));
        await time.advance(3);
        await gate();
        expect(await talkThrough(player, time, [], 12)).toContain('You need to talk to the Survival Guide');
        expect(self().position.x).toBeGreaterThan(3089);
        goToTutorialStep(self(), Step.survivalDone);
        await gate();
        await until(() => self().position.x <= 3089, 20);
        expect(tutorialStep(self())).toBe(Step.findChef);
        expect(await progress()).toBe(3);
    });
});
