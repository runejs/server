import { goToTutorialStep, showTutorialTabs } from '@plugins/tutorial-island/instructions';
import { Step, tutorialStep } from '@plugins/tutorial-island/progress';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's Mining Instructor, played through (plans: review/tutorial-island.md C11): both rocks prospected and
 * mined, the bar smelted, the dagger and nothing else smithed, and the gate out of the mine, shut until it is done.
 */
const COPPER = 3042;
const TIN = 3043;
/** Not the other thing called Furnace beside it (2785), which does nothing. */
const FURNACE = 3044;
const ANVIL = 2783;
const INVENTORY = 3;
const PROGRESS_VARP = 406;
const DAGGER = 1205;
const BRONZE_AXE = 1351;

describe('Tutorial Island: the Mining Instructor', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(key);
    const progress = async (): Promise<number> => (await player.varp(PROGRESS_VARP)).value - 1;
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.visible && widget.text)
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
    /** Clicks something and plays through whatever it says, once the player has got there. */
    const click = async (what: string | number, option: string, choices: string[] = [], ticks = 80): Promise<string> => {
        await clickInView(player, time, (await find(what)).ref, option);
        return talkThrough(player, time, choices, ticks);
    };
    const walkTo = async (x: number, y: number): Promise<void> => {
        await player.walkTo(x, y);
        for (let tick = 0; tick < 30 && (self().position.x !== x || self().position.y !== y); tick++) {
            await time.advance(1);
        }
        expect([self().position.x, self().position.y]).toEqual([x, y]);
    };
    const use = async (key: string, on: number): Promise<void> => {
        await player.openTab(INVENTORY);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(key)}`, 'Use');
        await clickInView(player, time, (await find(on)).ref, 'Use');
    };
    const until = async (done: () => boolean, ticks = 30): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 99, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3081, y: 9502 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        goToTutorialStep(self(), Step.findMiningInstructor);
        showTutorialTabs(self());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Dezzick send the player to prospect both rocks', async () => {
        expect(await click('Mining Instructor', 'Talk-to')).toContain('My name is Dezzick');
        expect(await instructions()).toContain('Prospecting.');
        expect(await progress()).toBe(7);
        expect(await click(TIN, 'Mine')).toContain('You are not ready to mine yet.');
        expect(await click(TIN, 'Prospect')).toContain('This rock contains tin.');
        expect(await instructions()).toContain("there's tin in the grey rocks");
        // The one they know already leads nowhere
        await click(TIN, 'Prospect');
        expect(tutorialStep(self())).toBe(Step.prospectedTin);
        expect(await click(COPPER, 'Prospect')).toContain('This rock contains copper.');
        expect(tutorialStep(self())).toBe(Step.prospectedCopperLast);
    });

    it('gives a pickaxe, and has them mine both ores', async () => {
        const said = await click('Mining Instructor', 'Talk-to');
        expect(said).toContain('I prospected both types of rock!');
        expect(said).toContain('Dezzick gives you a');
        expect(held('rs:bronze_pickaxe')).toBe(1);
        expect(await click(COPPER, 'Mine')).toContain('You manage to mine some copper.');
        expect(await instructions()).toContain('Now you have some copper ore you just need some tin ore');
        expect(await click(TIN, 'Mine')).toContain('You manage to mine some tin.');
        expect([held('rs:copper_ore'), held('rs:tin_ore')]).toEqual([1, 1]);
        expect(self().skills.mining.exp).toBe(35);
        expect(await instructions()).toContain('Smelting.');
        expect(await progress()).toBe(8);
    });

    it('has them smelt a bar', async () => {
        await walkTo(3079, 9499);
        await use('rs:tin_ore', FURNACE);
        await until(() => held('rs:bronze_bar') === 1);
        await time.advance(2);
        expect([held('rs:copper_ore'), held('rs:tin_ore')]).toEqual([0, 0]);
        // Said over the box, by the client's own "Click to continue"
        expect(tutorialStep(self())).toBe(Step.barMade);
    });

    it('gives a hammer, and has them smith a dagger and nothing else', async () => {
        expect(await click('Mining Instructor', 'Talk-to')).toContain('How do I make a weapon out of this?');
        expect(held('rs:hammer')).toBe(1);
        const make = async (itemId: number): Promise<void> => {
            await use('rs:bronze_bar', ANVIL);
            await until(() => self().interfaceState.findWidget(312) !== null);
            await time.advance(2);
            expect(await instructions()).toContain('Now you have the Smithing menu open');
            const box = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.items?.some(item => item.id === itemId))!;
            // A column of 32-pixel cells, 22 apart
            const row = box.items!.find(item => item.id === itemId)!.slot;
            await player.menuPick(box.x + 16, box.y + row * 54 + 16, 'Make');
        };
        await make(BRONZE_AXE);
        expect(await talkThrough(player, time, [], 8)).toContain('You cannot make this on Tutorial Island.');
        expect(held('rs:bronze_bar')).toBe(1);
        await make(DAGGER);
        await until(() => held('rs:bronze_dagger') === 1);
        await time.advance(1);
        expect(await instructions()).toContain("You've finished in this area.");
    });

    it('opens the gate only now', async () => {
        await walkTo(3092, 9502);
        goToTutorialStep(self(), Step.smithDagger);
        expect(await click('Gate', 'Open', [], 12)).toContain('You need to finish with Mining and Smithing first.');
        goToTutorialStep(self(), Step.miningDone);
        await clickInView(player, time, (await find('Gate')).ref, 'Open');
        await until(() => self().position.x >= 3095);
        expect(tutorialStep(self())).toBe(Step.findCombatInstructor);
        expect(await instructions()).toContain('In this area you will find out about combat');
        expect(await progress()).toBe(9);
    });

    it('goes over it again when asked', async () => {
        self().teleport(self().position.copy().setX(3081).setY(9502));
        await time.advance(3);
        const said = await click('Mining Instructor', 'Talk-to', ['Tell me about smelting again.', "Nope, I'm ready to move on!"]);
        expect(said).toContain('What would you like to hear more about?');
        expect(said).toContain('Smelting is very easy.');
        expect(said).toContain('Ok then,');
    });
});
