import { widgets } from '@engine/config/config-handler';
import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's Master Chef and the way to the Quest Guide, played through (plans: review/tutorial-island.md C8,
 * C9): his doors, the dough and the loaf, and the music, emotes and settings tabs, the last to turn on run.
 */
const INVENTORY = 3;
const SETTINGS = 11;
const EMOTES = 12;
const MUSIC = 13;
const PROGRESS_VARP = 406;
const RUN_VARP = 173;
const CHEER = 8;
const RUN = 0;

describe('Tutorial Island: the Master Chef', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(key);
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.text && !widget.hidden)
            .map(widget => widget.text)
            .join(' ');
    const tabs = async () => (await player.interfaces()).interfaces.tabs;
    const progress = async (): Promise<number> => (await player.varp(PROGRESS_VARP)).value - 1;
    const find = async (name: string, near?: { x: number; y: number }) => {
        const to = near ?? self().position;
        const far = (at: { x: number; y: number }) => Math.hypot(at.x - to.x, at.y - to.y);
        return (await player.look(16)).entities.filter(entity => entity.name === name).sort((a, b) => far(a.at) - far(b.at))[0];
    };
    const open = async (x: number, y: number): Promise<string> => {
        await clickInView(player, time, (await find('Door', { x, y })).ref, 'Open');
        return talkThrough(player, time, [], 10);
    };
    const talk = async (choices: string[] = []): Promise<string> => {
        await clickInView(player, time, (await find('Master Chef')).ref, 'Talk-to');
        return talkThrough(player, time, choices, 80);
    };
    /** Opens a tab as it flashes; the client tells of the click as it redraws the tabs, a tick or two on. */
    const openFlashing = async (tab: number): Promise<void> => {
        await player.openTab(tab);
        await time.advance(4);
    };
    const walkTo = async (x: number, y: number): Promise<void> => {
        await player.walkTo(x, y);
        const at = () => [self().position.x, self().position.y];
        for (let tick = 0; tick < 20 && (at()[0] !== x || at()[1] !== y); tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual([x, y]);
    };
    const use = async (key: string, on: string): Promise<void> => {
        await player.openTab(INVENTORY);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(key)}`, 'Use');
        const row = (await player.menuFor(on)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(on, row.option);
        await time.advance(8);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3080, y: 3084 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findChef);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lets the player in to Lev, who gives the makings of dough', async () => {
        await open(3078, 3084);
        expect(self().position.x).toBeLessThanOrEqual(3078);
        expect(await instructions()).toContain('Talk to the chef indicated.');
        const said = await talk();
        expect(said).toContain('I am the Master Chef, Lev.');
        expect(said).toContain('You call THAT cooking?');
        expect([held('rs:bucket_of_water'), held('rs:pot_of_flour:2516')]).toEqual([1, 1]);
        expect(await instructions()).toContain('Making dough.');
    });

    it('has the player mix the dough and bake it, and teaches the music player', async () => {
        await use('rs:bucket_of_water', `item:${self().inventory.findIndex('rs:pot_of_flour:2516')}`);
        expect(['rs:bucket_of_water', 'rs:pot_of_flour:2516', 'rs:bucket', 'rs:pot', 'rs:bread_dough'].map(held)).toEqual([0, 0, 1, 1, 1]);
        expect(await instructions()).toContain('Cooking dough.');
        expect(await progress()).toBe(3);
        await walkTo(3075, 3082);
        await use('rs:bread_dough', (await find('Range')).ref);
        expect([held('rs:bread_dough'), held('rs:bread')]).toEqual([0, 1]);
        expect(self().skills.cooking.exp).toBe(40);
        expect(await progress()).toBe(4);
        expect((await tabs())[EMOTES]).toBe(-1);
        await walkTo(3073, 3090);
        expect(await open(3072, 3090)).toContain("You need to finish the Cooking Guide's tasks first.");
        expect(await instructions()).toContain('Your first loaf of bread.');
        await openFlashing(MUSIC);
        expect(await instructions()).toContain('The music player.');
    });

    it('tells the player again what they ask for, under its own heading', async () => {
        const said = await talk(['Music.', 'Nothing, thanks.']);
        expect(said).toContain('What would you like to hear more about?');
        expect(said).toContain('created by the great bard Ian.');
        expect(said).not.toContain('Select an Option');
    });

    it('lets them out, and teaches the emotes', async () => {
        await walkTo(3073, 3090);
        await open(3072, 3090);
        await time.advance(2);
        expect(await instructions()).toContain('Now, how about showing some feelings?');
        expect(await progress()).toBe(5);
        await openFlashing(EMOTES);
        expect(await instructions()).toContain('try an emote.');
        await player.click(`widget:${(widgets.emotesTab << 16) | CHEER}`);
        await time.advance(2);
        expect(await instructions()).toContain("It's only a short distance to the next guide.");
    });

    it('teaches running, with run turned off first', async () => {
        self().settings.runEnabled = true;
        await openFlashing(SETTINGS);
        expect(self().settings.runEnabled).toBe(false);
        expect((await player.varp(RUN_VARP)).value).toBe(0);
        expect(await instructions()).toContain('click on the run button now.');
        await player.click(`widget:${(widgets.settingsTab << 16) | RUN}`);
        await time.advance(2);
        expect(self().settings.runEnabled).toBe(true);
        expect(await instructions()).toContain('Now that you have the run button turned on');
        self().teleport(self().position.copy().setX(3086).setY(3128));
        await time.advance(3);
        await open(3086, 3126);
        expect(tutorialStep(self())).toBe(Step.findQuestGuide);
        expect(await instructions()).toContain('He will tell you all about quests.');
    });
});
