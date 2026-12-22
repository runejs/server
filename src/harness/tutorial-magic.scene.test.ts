import { gameId, widgets } from '@engine/config/config-handler';
import { goToTutorialStep, openProgressBar, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's Magic Instructor and the way off it, played through (plans: review/tutorial-island.md C16, C17): the
 * first spell at a chicken splashes and the second does not, and the player goes to Lumbridge with the kit everyone has.
 */
const MAGIC = 6;
const WIND_STRIKE = 0;
const HOME_TELEPORT = 591;
const PROGRESS_VARP = 406;

describe('Tutorial Island: the Magic Instructor', () => {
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
    const held = (key: string) => self().inventory.amount(key);
    const cast = async (): Promise<void> => {
        await player.openTab(MAGIC);
        await time.advance(1);
        await player.click(`widget:${(widgets.standardSpellbookTab << 16) | WIND_STRIKE}`);
        await clickInView(player, time, (await find('Chicken')).ref, 'Cast');
    };
    const until = async (done: () => boolean, ticks = 40): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 103, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3140, y: 3088 }, inventory: [gameId('rs:rune_platebody')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findMagicInstructor);
        showTutorialTabs(self());
        openProgressBar(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('teaches the spells, which he speaks of as they are opened', async () => {
        expect(await click('Magic Instructor', 'Talk-to')).toContain('My name is Terrova.');
        expect(await instructions()).toContain('Open up your final menu.');
        await openFlashing(MAGIC);
        expect(await talkThrough(player, time, [], 40)).toContain('Terrova gives you five');
        expect([held('rs:air_rune'), held('rs:mind_rune')]).toEqual([5, 5]);
        expect(await progress()).toBe(19);
        expect(await instructions()).toContain('Cast Wind Strike at a chicken.');
    });

    it('lets nobody teleport away or fight a chicken by hand', async () => {
        const { x, y } = self().position;
        await player.openTab(MAGIC);
        await time.advance(1);
        await player.click(`widget:${(widgets.standardSpellbookTab << 16) | HOME_TELEPORT}`);
        await time.advance(3);
        expect((await player.look()).chat.map(line => line.text)).toContain(
            "You can't cast this spell until you have completed the Tutorial.",
        );
        expect([self().position.x, self().position.y]).toEqual([x, y]);
        expect(await click('Chicken', 'Attack', [], 12)).toContain('Cast the Wind Strike spell from your spellbook');
    });

    it('has the first spell splash and the second land', async () => {
        await cast();
        await until(() => step() === Step.spellSplashed);
        await time.advance(2);
        expect(await instructions()).toContain("Sadly it didn't have any effect this");
        await time.advance(6);
        expect(await click('Magic Instructor', 'Talk-to')).toContain('Terrova gives you some');
        await cast();
        await until(() => step() === Step.spellLanded);
        await time.advance(2);
        expect(await instructions()).toContain('You have almost completed the tutorial!');
    });

    it('sends the player to Lumbridge out of the tutorial, with the kit and nothing they had', async () => {
        expect(await click('Magic Instructor', 'Talk-to', ['No.'])).toContain('Do you want to go to the mainland?');
        expect(step()).toBe(Step.spellLanded);
        const said = await click('Magic Instructor', 'Talk-to', ['Yes.'], 160);
        expect(said).toContain('When you get to Lumbridge, look for this icon on your');
        expect(said).toContain('Welcome to Lumbridge! To get more help, simply click on the');
        expect(said).toContain('Home Port spell.');
        expect([self().position.x, self().position.y]).toEqual([3222, 3222]);
        expect(step()).toBeUndefined();
        expect([held('rs:rune_platebody'), held('rs:bronze_axe'), held('rs:bronze_arrow'), held('rs:air_rune')]).toEqual([0, 1, 25, 25]);
        expect(self().inventory.items.filter(Boolean)).toHaveLength(18);
        expect(self().bank.items.flatMap(item => (item ? [[item.itemId, item.amount]] : []))).toEqual([[995, 25]]);
        const { interfaces } = await player.interfaces();
        expect(interfaces.dialogue).toBeNull();
        expect(self().interfaceState.screenOverlayWidget).toBeNull();
        expect(interfaces.tabs.filter(widget => widget !== -1)).toHaveLength(13);
        const { exp } = self().skills.magic;
        self().skills.magic.exp = 400;
        self().skills.addExp('magic', 10);
        expect(self().skills.magic.exp).toBe(410);
        self().skills.magic.exp = exp;
    });

    it('is not begun again by logging in', async () => {
        await scene.relog(time);
        expect(step()).toBeUndefined();
        expect((await player.interfaces()).interfaces.tabs.filter(widget => widget !== -1)).toHaveLength(13);
    });
});
