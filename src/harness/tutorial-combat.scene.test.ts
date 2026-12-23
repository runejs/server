import { gameId, widgets } from '@engine/config/config-handler';
import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's Combat Instructor, played through (plans: review/tutorial-island.md C12): the worn inventory and
 * combat tabs taught, a rat killed with a sword in the pit and one with a bow from outside it, and the ladder out.
 */
const COMBAT = 0;
const INVENTORY = 3;
const WORN = 4;
const STATS_BUTTON = 24;
const PIT_GATE = 3022;
const LADDER = 3030;
const PROGRESS_VARP = 406;
const UNDERGROUND = 6400;

describe('Tutorial Island: the Combat Instructor', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(key);
    const step = () => tutorialStep(self());
    const progress = async (): Promise<number> => (await player.varp(PROGRESS_VARP)).value - 1;
    const tab = async (index: number): Promise<number> => (await player.interfaces()).interfaces.tabs[index];
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.text && !widget.hidden)
            .map(widget => widget.text)
            .join(' ');
    /** The nearest thing of a name, or of an object id. */
    const find = async (what: string | number) => {
        const { x, y } = self().position;
        const [nearest] = (await player.look(18)).entities
            .filter(entity => (typeof what === 'string' ? entity.name === what : entity.type === 'object' && entity.id === what))
            .sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
        return nearest;
    };
    const click = async (what: string | number, option: string, choices: string[] = [], ticks = 80): Promise<string> => {
        await clickInView(player, time, (await find(what)).ref, option);
        return talkThrough(player, time, choices, ticks);
    };
    const talk = (choices: string[] = []): Promise<string> => click('Combat Instructor', 'Talk-to', choices);
    /** Opens a tab as it flashes; the client tells of the click as it redraws the tabs, a tick or two on. */
    const openFlashing = async (index: number): Promise<void> => {
        await player.openTab(index);
        await time.advance(4);
    };
    const wield = async (key: string): Promise<void> => {
        await player.openTab(INVENTORY);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(key)}`, 'Wield');
        await time.advance(2);
    };
    const until = async (done: () => boolean, ticks: number): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 100, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3104, y: 9506 }, inventory: [gameId('rs:bronze_dagger')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findCombatInstructor);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('teaches the worn inventory, before which nothing can be wielded', async () => {
        await wield('rs:bronze_dagger');
        expect(await talkThrough(player, time, [], 8)).toContain("You'll be told how to equip items later.");
        expect(await talk()).toContain('I am Vannaka, the greatest swordsman alive.');
        expect(await instructions()).toContain('Wielding weapons.');
        await openFlashing(WORN);
        expect(await instructions()).toContain("notice the button 'Show Equipment Stats'.");
        await player.click(`widget:${(widgets.equipment.widgetId << 16) | STATS_BUTTON}`);
        await time.advance(2);
        expect(await instructions()).toContain('Worn interface');
    });

    it('has the player wield the dagger, then a sword and shield, and only then shows the combat tab', async () => {
        await wield('rs:bronze_dagger');
        expect(step()).toBe(Step.daggerHeld);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const said = await talk();
        expect(said).toContain("that little butter knife isn't going to protect you much.");
        expect(said).toContain('The Combat Guide gives you a');
        expect([held('rs:bronze_sword'), held('rs:wooden_shield')]).toEqual([1, 1]);
        await wield('rs:bronze_sword');
        expect(await tab(COMBAT)).toBe(-1);
        await wield('rs:wooden_shield');
        expect(step()).toBe(Step.openCombat);
        expect(await tab(COMBAT)).not.toBe(-1);
        await openFlashing(COMBAT);
        expect(await instructions()).toContain('This is your combat interface.');
        expect(await progress()).toBe(10);
    });

    it('has them kill a rat in the pit', async () => {
        await clickInView(player, time, (await find(PIT_GATE)).ref, 'Open');
        await until(() => step() === Step.inRatPit, 30);
        await time.advance(3);
        expect(self().position.x).toBeLessThan(3111);
        expect(await instructions()).toContain('Attacking.');
        // On their last hitpoint, which the rats never take
        self().skills.hitpoints.level = 1;
        await clickInView(player, time, (await find('Giant rat')).ref, 'Attack');
        await time.advance(2);
        expect(await instructions()).toContain('Sit back and watch.');
        await until(() => step() === Step.firstKill, 120);
        expect(self().skills.hitpoints.level).toBeGreaterThanOrEqual(1);
        expect(self().position.y).toBeGreaterThan(UNDERGROUND);
        expect(await instructions()).toContain("Well done, you've made your first kill!");
    });

    it('gives a bow and arrows for the next, from outside the pit', async () => {
        // Out through the gate, as he says
        await clickInView(player, time, (await find(PIT_GATE)).ref, 'Open');
        await until(() => self().position.x >= 3111, 30);
        await time.advance(2);
        const said = await talk();
        expect(said).toContain('I did it! I killed a giant rat!');
        expect(said).toContain("Let's try some ranged attacking");
        expect([held('rs:shortbow'), held('rs:bronze_arrow')]).toEqual([1, 50]);
        expect(await progress()).toBe(11);
        expect(await click(PIT_GATE, 'Open', [], 25)).toContain("No, don't enter the pit.");
        await wield('rs:shortbow');
        await wield('rs:bronze_arrow');
        await clickInView(player, time, (await find('Giant rat')).ref, 'Attack');
        await until(() => step() === Step.combatDone, 200);
        expect(self().position.x).toBeGreaterThanOrEqual(3111);
        expect(await instructions()).toContain('You have completed the tasks here.');
    });

    it('goes over it again, and lets them up to the bank', async () => {
        expect(await talk(["Nope, I'm ready to move on!"])).toContain('What would you like to hear more about?');
        await player.walkTo(3112, 9524);
        await until(() => self().position.y === 9524, 40);
        await clickInView(player, time, (await find(LADDER)).ref, 'Climb-up');
        await until(() => self().position.y < UNDERGROUND, 40);
        await time.advance(3);
        expect(step()).toBe(Step.findBank);
        expect(await instructions()).toContain('Banking.');
        expect(await progress()).toBe(13);
    });
});
