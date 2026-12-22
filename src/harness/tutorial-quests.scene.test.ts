import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's Quest Guide, played through (plans: review/tutorial-island.md C10): the quest journal taught, and
 * his ladder, which he keeps the player off until then, down to the Mining Instructor's caves and back.
 */
const QUESTS = 2;
const PROGRESS_VARP = 406;
const UNDERGROUND = 6400;

describe('Tutorial Island: the Quest Guide', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text)
            .join(' ');
    const click = async (name: string, option: string): Promise<void> => {
        const { x, y } = self().position;
        const [nearest] = (await player.look(16)).entities
            .filter(entity => entity.name === name)
            .sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
        await clickInView(player, time, nearest.ref, option);
    };
    const talk = async (choices: string[] = []): Promise<string> => {
        await click('Quest Guide', 'Talk-to');
        return talkThrough(player, time, choices, 80);
    };
    const climb = async (option: string, underground: boolean): Promise<void> => {
        await click('Ladder', option);
        for (let tick = 0; tick < 20 && self().position.y > UNDERGROUND !== underground; tick++) {
            await time.advance(1);
        }
        expect(self().position.y > UNDERGROUND).toBe(underground);
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 98, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3086, y: 3123 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findQuestGuide);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps the player off the ladder until he is done with them', async () => {
        await click('Ladder', 'Climb-down');
        expect(await talkThrough(player, time, [], 15)).toContain("I don't think you're ready to go down there yet.");
        expect(self().position.y).toBeLessThan(UNDERGROUND);
    });

    it('teaches the quest journal', async () => {
        expect((await player.interfaces()).interfaces.tabs[QUESTS]).toBe(-1);
        expect(await talk()).toContain("I'm here to tell you all about quests.");
        expect((await player.varp(PROGRESS_VARP)).value).toBe(7);
        expect(await instructions()).toContain('Open the Quest Journal.');
        expect(await talk()).toContain('Have you not opened that menu yet?');
        await player.openTab(QUESTS);
        // The client tells of the click as it redraws the tabs, a tick or two on
        await time.advance(4);
        const tab = ((await player.interfaces()).widgets.tabArea ?? []).filter(widget => widget.text);
        expect(tab.find(widget => widget.text === "Cook's Assistant")?.color).toBe('f00000');
        expect(await instructions()).toContain('Your Quest Journal.');
        const said = await talk();
        expect(said).toContain('Now you have the journal open');
        expect(said).toContain('talking to a non-player character like me');
        expect(said).toContain('You may find some adventure in the caves under my house.');
        expect(await instructions()).toContain("It's time to enter some caves.");
    });

    it('tells them again if they ask', async () => {
        expect(await talk(['Yes!'])).toContain('Look out for the star icons on the minimap');
        expect(await talk(["Nope, I'm ready to move on!"])).toContain('Okay then.');
    });

    it('lets them down to the caves, and up again', async () => {
        await climb('Climb-down', true);
        expect(tutorialStep(self())).toBe(Step.findMiningInstructor);
        expect(await instructions()).toContain("Next let's get you a weapon");
        await climb('Climb-up', false);
        expect(tutorialStep(self())).toBe(Step.findMiningInstructor);
    });
});
