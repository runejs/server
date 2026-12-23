import { widgets } from '@engine/config/config-handler';
import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's bank and Financial Advisor, played through (plans: review/tutorial-island.md C13, C14): the bank with
 * its 25 coins, his advice, and the two doors that wait for them.
 */
const BOOTH = 3045;
const PROGRESS_VARP = 406;

describe('Tutorial Island: the bank and the Financial Advisor', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const step = () => tutorialStep(self());
    const progress = async (): Promise<number> => (await player.varp(PROGRESS_VARP)).value - 1;
    const banked = () => self().bank.items.flatMap(item => (item ? [[item.itemId, item.amount]] : []));
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.text && !widget.hidden)
            .map(widget => widget.text)
            .join(' ');
    /** The nearest thing of a name, or of an object id. */
    const find = async (what: string | number, near = self().position) => {
        const [nearest] = (await player.look(18)).entities
            .filter(entity => (typeof what === 'string' ? entity.name === what : entity.type === 'object' && entity.id === what))
            .sort((a, b) => Math.hypot(a.at.x - near.x, a.at.y - near.y) - Math.hypot(b.at.x - near.x, b.at.y - near.y));
        return nearest;
    };
    const click = async (what: string | number, option: string, choices: string[] = []): Promise<string> => {
        await clickInView(player, time, (await find(what)).ref, option);
        return talkThrough(player, time, choices, 80);
    };
    const walkTo = async (x: number, y: number): Promise<void> => {
        await player.walkTo(x, y);
        for (let tick = 0; tick < 30 && (self().position.x !== x || self().position.y !== y); tick++) {
            await time.advance(1);
        }
        expect([self().position.x, self().position.y]).toEqual([x, y]);
    };
    const open = async (door: number): Promise<string> => {
        await clickInView(player, time, (await find(door)).ref, 'Open');
        return talkThrough(player, time, [], 14);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3122, y: 3122 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findBank);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the bank, with 25 coins in it and nothing else, and not without being asked to', async () => {
        await walkTo(3124, 3124);
        expect(await open(3024)).toContain('You need to open your bank first.');
        expect(await click(BOOTH, 'Use', ['No thanks.'])).toContain('Good day, would you like to access your bank account?');
        expect([step(), banked()]).toEqual([Step.findBank, []]);
        await click('Banker', 'Talk-to', ['Yes.']);
        expect((await player.interfaces()).interfaces.screen).toBe(widgets.bank.screenWidget.widgetId);
        expect(banked()).toEqual([[995, 25]]);
        expect(await instructions()).toContain('This is your bank box.');
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        await click(BOOTH, 'Use', ['Yes.']);
        expect(banked()).toEqual([[995, 25]]);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    });

    it('has the Financial Advisor heard out before his door opens', async () => {
        await walkTo(3124, 3124);
        await open(3024);
        await time.advance(2);
        expect(await instructions()).toContain('Financial advice.');
        expect(await progress()).toBe(14);
        await walkTo(3129, 3124);
        expect(await open(3025)).toContain('You need to talk to the Financial Advisor before');
        expect(await click('Financial Advisor', 'Talk-to')).toContain('you can create or catch your own');
        expect(await instructions()).toContain('Continue through the next door.');
        expect(await click('Financial Advisor', 'Talk-to', ['Yes!'])).toContain('Would you like to hear about making money again?');
        await walkTo(3129, 3124);
        await open(3025);
        await time.advance(2);
        expect(step()).toBe(Step.findChapel);
        expect(await instructions()).toContain('Follow the path to the chapel and enter it.');
        expect(await progress()).toBe(15);
    });
});
