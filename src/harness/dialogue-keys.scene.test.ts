import { gameId } from '@engine/config/item-keys';
import { incomingPackets } from '@engine/net/inbound-packet-handler';
import { dialogue, goto } from '@engine/world/actor/dialogue';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The packets a click on a dialogue sends: a page's, an option's or a "make" box's button, and a bar's to smelt. */
const PAGE_CLICK = 132;
const BUTTON_CLICK = 64;

const HANS_AT = { x: 3222, y: 3222 };
const BESIDE_HANS = { x: 3222, y: 3221 };

/** The keyboard in the chatbox's dialogues: the client's own addition, after OSRS's interface scripts. */
describe('dialogues by the keyboard', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let pages: jest.SpyInstance;
    let buttons: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;

    const begin = async (seed: number, dialogueKeys?: boolean): Promise<void> => {
        scene = await Scene.create({ seed, dialogueKeys });
        scene.placePlayer({ at: BESIDE_HANS, skills: { fletching: 5, crafting: 20 } });
        await scene.spawnNpc('rs:hans', HANS_AT);
        ({ player, time } = await scene.begin());
        await time.advance(2);
        pages = jest.spyOn(incomingPackets.get(PAGE_CLICK)!, 'handler');
        buttons = jest.spyOn(incomingPackets.get(BUTTON_CLICK)!, 'handler');
    };
    const end = async (): Promise<void> => {
        pages.mockRestore();
        buttons.mockRestore();
        await scene.destroy();
    };
    const press = async (key: string): Promise<void> => {
        await player.pressKey(key);
        await time.advance(2);
    };
    /** The words in the chatbox. Talk has a slot of its own there; level-ups and "make" boxes come in the other. */
    const box = async (): Promise<string> => {
        const { chatbox, dialogue: permanent } = (await player.interfaces()).widgets;
        return (chatbox ?? permanent ?? [])
            .filter(({ visible, text }) => visible && text)
            .map(({ text }) => text)
            .join(' ');
    };
    /** What stands in the chat line. Letting go of a key that is not down types nothing. */
    const chatLine = async (): Promise<string> => (await player.keyEvent('0', false)).chatInput;
    const prompt = async (): Promise<string | null> => (await player.keyEvent('0', false)).prompt;
    const clear = async (): Promise<void> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        pages.mockClear();
        buttons.mockClear();
    };
    /** Pages of the player's own words, one box each. */
    const talk = (...lines: string[]): void => {
        void dialogue(
            [self()],
            lines.map(line => text => line),
        ).catch(() => undefined);
    };
    const giveOnly = (...keys: string[]): void => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
    };
    const count = (key: string): number => self().inventory.items.filter(item => item?.itemId === gameId(key)).length;
    const useOn = async (used: string, on: string): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(used))}`, 'Use');
        await time.advance(1);
        const target = `item:${self().inventory.findIndex(gameId(on))}`;
        await player.click(target, (await player.menuFor(target)).menu.find(({ option }) => option?.startsWith('Use'))!.option!);
        await time.advance(2);
    };

    describe('with the setting as it comes', () => {
        beforeAll(async () => begin(151), 240_000);
        afterAll(end);
        beforeEach(clear);

        it('take one through a whole conversation, a packet for each page', async () => {
            // Two pages, five options, one of which goes back to the second page: the scene's own, whatever anyone says in the game
            void dialogue(
                [self()],
                [
                    text => 'Welcome!',
                    (text, tag_question) => 'How do you feel?',
                    options => [
                        'Love it!',
                        [text => 'Loving it.'],
                        'Kind of cool.',
                        [text => 'Bit of a weird gimmick.', text => 'Please let us know.'],
                        'Not my cup of tea.',
                        [text => 'Keep at it.'],
                        "It's the worst.",
                        [text => 'Sorry to hear that.'],
                        'What?',
                        [text => 'What?...', goto('tag_question')],
                    ],
                ],
            ).catch(() => undefined);
            await time.advance(2);
            expect(await box()).toContain('Welcome!');
            await press('space');
            expect(await box()).toContain('How do you feel');
            await press('space');
            expect(await box()).toContain("It's the worst.");
            // Space is no option, and a sixth there is not
            await press('space');
            await press('6');
            expect(pages).toHaveBeenCalledTimes(2);
            await press('5');
            expect(await box()).toContain('What?...');
            await press('space');
            await press('space');
            expect(await box()).toContain('Kind of cool.');
            await press('numpad2');
            expect(await box()).toContain('Bit of a weird gimmick.');
            await press('space');
            expect(await box()).toContain('Please let us know');
            await press('space');
            expect(self().interfaceState.widgetOpen('chatbox')).toBe(false);
            expect(pages).toHaveBeenCalledTimes(8);
            expect(await chatLine()).toBe('');
        });

        it('turn a page a tick while held, and type nothing after the last', async () => {
            const LINES = ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.'];
            talk(...LINES);
            await time.advance(2);
            let ticks = 0;
            for (; self().interfaceState.widgetOpen('chatbox') && ticks < 20; ticks++) {
                // A keyboard repeats many times a tick: the page takes one
                for (let repeat = 0; repeat < 5; repeat++) {
                    await player.keyEvent('space', true);
                }
                await time.advance(1);
            }
            expect(pages).toHaveBeenCalledTimes(LINES.length);
            expect(ticks).toBeLessThanOrEqual(LINES.length + 1);
            for (let tick = 0; tick < 3; tick++) {
                await player.keyEvent('space', true);
                await time.advance(1);
            }
            expect(await chatLine()).toBe('');
            await player.keyEvent('space', false);
        });

        it('are typed as always with no dialogue open, and a line half typed is kept through one', async () => {
            for (const key of ['1', 'space', '2', 'space']) {
                await press(key);
            }
            expect(await chatLine()).toBe('1 2 ');
            talk('One.');
            await time.advance(2);
            await press('3');
            await press('space');
            expect(self().interfaceState.widgetOpen('chatbox')).toBe(false);
            expect(await chatLine()).toBe('1 2 ');
            await press('3');
            expect(await chatLine()).toBe('1 2 3');
            await player.say('!');
            await time.advance(3);
            expect((await player.look(0)).chat.at(-1)!.text).toBe('1 2 3!');
        });

        it('pick an item to make, and space the only one', async () => {
            giveOnly('rs:knife', 'rs:logs', 'rs:logs');
            await useOn('rs:knife', 'rs:logs');
            // Neither is one of its four, and neither is typed into the chat line behind the box
            await press('space');
            await press('7');
            expect(pages).not.toHaveBeenCalled();
            expect(await chatLine()).toBe('');
            await player.keyEvent('2', true);
            await player.keyEvent('2', true);
            await player.keyEvent('2', false);
            await time.advance(8);
            expect(pages).toHaveBeenCalledTimes(1);
            expect(count('rs:shortbow_u')).toBe(1);
            expect(count('rs:logs')).toBe(1);

            giveOnly('rs:chisel', 'rs:uncut_sapphire', 'rs:uncut_sapphire');
            await useOn('rs:chisel', 'rs:uncut_sapphire');
            await press('space');
            await time.advance(6);
            expect(pages).toHaveBeenCalledTimes(2);
            expect(buttons).not.toHaveBeenCalled();
            expect(count('rs:sapphire')).toBe(1);
        });

        it('pick a bar to smelt among nine', async () => {
            const clicked = jest.spyOn(self().actionPipeline, 'call');
            self().interfaceState.openWidget(311, { slot: 'chatbox', multi: true });
            await time.advance(2);
            await press('9');
            // Runite's four buttons are the last, and "Smelt 1" lies on top of them
            expect(clicked).toHaveBeenCalledWith('button', self(), 311, 48);
            clicked.mockRestore();
        });

        it('leave an amount being entered all its keys', async () => {
            const entered: number[] = [];
            const listening = self().numericInputEvent.subscribe(amount => entered.push(amount));
            talk('One.');
            await time.advance(2);
            self().outgoingPackets.showNumberInputDialogue();
            await time.advance(1);
            await press('1');
            await press('space');
            await press('2');
            expect(await prompt()).toBe('12');
            expect(pages).not.toHaveBeenCalled();
            await player.say('5');
            await time.advance(2);
            expect(entered).toEqual([125]);
            listening.unsubscribe();
        });

        it('close the box of a new level', async () => {
            self().skills.fletching.addExp(400);
            await time.advance(3);
            expect(await box()).toContain('Click here to continue');
            await press('space');
            expect(await box()).toBe('');
            expect(pages).toHaveBeenCalledTimes(1);
            expect(await chatLine()).toBe('');
        });

        it('do not answer the box that destroys an item', async () => {
            giveOnly('rs:silverlight_key');
            await player.openTab(3);
            await time.advance(1);
            await player.click('item:0', 'Destroy');
            await time.advance(2);
            for (const key of ['1', '2', 'space']) {
                await press(key);
            }
            expect(await box()).toContain('Are you sure you want to destroy this object?');
            expect(pages).not.toHaveBeenCalled();
            expect(count('rs:silverlight_key')).toBe(1);
        });

        it('turn a page wherever a click would, but leave a window on the screen its digits', async () => {
            // The bank PIN keypad's own window
            self().interfaceState.openWidget(13, { slot: 'screen' });
            await time.advance(2);
            for (const key of ['1', '2', '3', '4', 'space']) {
                await press(key);
            }
            expect(self().interfaceState.widgetOpen('screen', 13)).toBe(true);
            expect(pages).not.toHaveBeenCalled();
            // The bars to smelt under it, then a new level
            self().interfaceState.openWidget(311, { slot: 'chatbox', multi: true });
            await time.advance(2);
            await press('3');
            expect(buttons).not.toHaveBeenCalled();
            self().skills.showLevelUpDialogue('crafting', 21);
            await time.advance(2);
            await press('space');
            expect(pages).toHaveBeenCalledTimes(1);
            expect(buttons).not.toHaveBeenCalled();
            await clear();

            talk('One.', 'Two.');
            await time.advance(1);
            self().camera.moveTo({ x: BESIDE_HANS.x, y: BESIDE_HANS.y - 6, height: 600 });
            await time.advance(1);
            expect((await player.cutsceneCamera())!.active).toBe(true);
            await press('space');
            expect(await box()).toContain('Two.');
            expect(pages).toHaveBeenCalledTimes(1);
            self().camera.reset();
            await press('space');
            expect(pages).toHaveBeenCalledTimes(2);
        });
    });

    describe('with the setting off', () => {
        beforeAll(async () => begin(152, false), 240_000);
        afterAll(end);

        it('do nothing', async () => {
            talk('One.');
            await time.advance(2);
            await press('space');
            await press('1');
            expect(pages).not.toHaveBeenCalled();
            expect(await box()).toContain('One.');
        });
    });
});
