import { gameId } from '@engine/config/config-handler';
import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's chapel, played through (plans: review/tutorial-island.md C15): Brother Brace on prayer and on the
 * friends and ignore lists, their three tabs, the bones of the rats, and his door.
 */
const FRIENDS = 8;
const IGNORES = 9;
const PRAYER = 5;
const INVENTORY = 3;
const DOOR = 3026;
const PROGRESS_VARP = 406;

describe('Tutorial Island: Brother Brace', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const step = () => tutorialStep(self());
    const progress = async (): Promise<number> => (await player.varp(PROGRESS_VARP)).value - 1;
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.text && !widget.hidden)
            .map(widget => widget.text)
            .join(' ');
    const find = async (what: string | number) => {
        const { x, y } = self().position;
        const [nearest] = (await player.look(18)).entities
            .filter(entity => (typeof what === 'string' ? entity.name === what : entity.type === 'object' && entity.id === what))
            .sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
        return nearest;
    };
    const click = async (what: string | number, option: string, choices: string[] = [], ticks = 120): Promise<string> => {
        await clickInView(player, time, (await find(what)).ref, option);
        return talkThrough(player, time, choices, ticks);
    };
    /** Opens a tab as it flashes; the client tells of the click as it redraws the tabs, a tick or two on. */
    const openFlashing = async (tab: number): Promise<void> => {
        expect((await player.interfaces()).interfaces.tabs[tab]).not.toBe(-1);
        await player.openTab(tab);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 102, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3124, y: 3105 }, inventory: [gameId('rs:bones:2530')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findChapel);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('teaches prayer, with his door shut', async () => {
        expect(await click(DOOR, 'Open', [], 20)).toContain("You need to finish Brother Brace's tasks");
        expect(await click('Brother Brace', 'Talk-to')).toContain("I'm here to tell you all about Prayer.");
        expect(await instructions()).toContain('Click on the flashing icon to open the Prayer menu.');
        await openFlashing(PRAYER);
        expect(await instructions()).toContain("Talk with Brother Brace and he'll tell you about prayers.");
        expect(await click('Brother Brace', 'Talk-to')).toContain('Burying bones by clicking them in your inventory');
        await player.openTab(INVENTORY);
        await time.advance(1);
        await player.click('item:0', 'Bury');
        await time.advance(3);
        expect(self().skills.prayer.exp).toBe(4.5);
        // The message lies over the box as "Click to continue", and the next click anywhere only takes it away
        await player.openTab(INVENTORY);
        await time.advance(1);
    });

    it('teaches the friends and ignore lists', async () => {
        expect(await instructions()).toContain('Friends list.');
        expect((await player.interfaces()).interfaces.tabs[IGNORES]).toBe(-1);
        await openFlashing(FRIENDS);
        expect(await instructions()).toContain('This is your friends list.');
        await openFlashing(IGNORES);
        expect(await instructions()).toContain('This is your ignore list.');
        expect(await progress()).toBe(15);
        expect(await click('Brother Brace', 'Talk-to')).toContain('Are there rules on in-game behaviour?');
        expect(await progress()).toBe(16);
        expect(await instructions()).toContain("You're almost finished on tutorial island.");
    });

    it('goes over it again, and lets the player out', async () => {
        const said = await click('Brother Brace', 'Talk-to', ['Tell me about Prayers again.', "Nope, I'm ready to move on!"]);
        expect(said).toContain('Ah, yes, your Prayer list.');
        await click(DOOR, 'Open', [], 20);
        expect(step()).toBe(Step.findMagicInstructor);
        expect(await instructions()).toContain("Just follow the path to the Wizard's house");
        expect(await progress()).toBe(17);
    });
});
