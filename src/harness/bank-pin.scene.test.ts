import { widgets } from '@engine/config/config-handler';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { listen } from './util/listen';

/**
 * The bank PIN as a player goes through it (Jagex's Bank PIN FAQ, February 2006): its screens and the bank booth are
 * clicked in the client. The settings are opened by a call, not by talking to a banker, and the days pass by moving the
 * PIN's own dates.
 */
describe('a bank PIN', () => {
    const BANK = widgets.bank.screenWidget.widgetId;
    const KEYPAD = widgets.bank.pinKeypadWidget.widgetId;
    const SETTINGS = widgets.bank.pinSettingsWidget.widgetId;
    const NUMBERS = 110;
    const GAME_SCREEN_HEIGHT = 338;
    /** pillory_wrong and pillory_success, as recorded (OSRS 782 t15, 2746 t59). */
    const [PIN_WRONG, PIN_RIGHT] = [2277, 2274];
    const DAY = 24 * 60 * 60 * 1000;
    const stills = process.env.RUNEJS_STILLS;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const pin = () => self().savedMetadata.bankPin;

    /** What is on the screen: the texts of other states are moved off it. */
    const shown = async (): Promise<WidgetView[]> =>
        ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.y < GAME_SCREEN_HEIGHT);
    const words = async (): Promise<string[]> =>
        (await shown())
            .map(widget => widget.text)
            .filter((line): line is string => !!line)
            .map(line => line.trim());
    const open = async (): Promise<number | null> => (await player.look(0)).interfaces.screen;
    const told = async (): Promise<string[]> => (await player.look(0)).chat.map(line => line.text);
    const press = async (line: string): Promise<void> => {
        const button = (await shown()).find(widget => widget.text === line);
        if (!button) {
            throw new Error(`"${line}" is not on the screen: ${(await words()).join(' | ')}`);
        }
        await player.click(`widget:${button.id}`);
        await time.advance(2);
    };
    /** Clicks the button each digit is on at that moment, as the numbers move after every click. */
    const enter = async (digits: string): Promise<void> => {
        for (const digit of digits) {
            const number = (await shown()).find(
                widget => widget.id >= (KEYPAD << 16) + NUMBERS && widget.id < (KEYPAD << 16) + NUMBERS + 10 && widget.text === digit,
            )!;
            await player.click(`widget:${number.id - 10}`);
            await time.advance(2);
        }
    };
    const still = async (name: string): Promise<void> => {
        if (stills) {
            await player.screenshot(`${stills}/${name}.png`);
        }
    };
    const useBooth = async (): Promise<void> => {
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        const booth = (await player.look(12)).entities.find(
            entity => entity.name === 'Bank booth' && entity.options?.includes('Use-quickly'),
        )!;
        await clickInView(player, time, booth.ref, 'Use-quickly');
        await time.advance(8);
    };
    const askForSettings = async (): Promise<void> => {
        const { openPinSettings } = await import('@plugins/objects/bank/bank-pin-screens');
        self().interfaceState.closeAllSlots();
        openPinSettings(self());
        await time.advance(3);
    };
    const logInAgain = async (): Promise<void> => {
        await scene.relog(time);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111 });
        scene.placePlayer({ at: { x: 3012, y: 3356 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is not set to begin with: two choices, and the reminder of August 2006', async () => {
        await useBooth();
        expect(await open()).toBe(BANK);
        expect(pin()).toBeUndefined();
        await askForSettings();
        const lines = await words();
        await still('settings');
        expect(lines).toEqual(
            expect.arrayContaining(['No PIN set', '3 days', 'Set a PIN', 'Change your recovery delay', 'that they should NEVER']),
        );
        expect(lines.filter(line => /Change your PIN|Delete your PIN|Cancel|really/.test(line))).toEqual([]);
        await press('Change your recovery delay');
        expect(await words()).toContain('7 days');
    });

    it('is set by entering it twice, and waits 7 days with the bank still open to all', async () => {
        await press('Set a PIN');
        await still('confirm');
        await press('Yes, I really want to do that.');
        expect(await words()).toEqual(expect.arrayContaining(['Bank of RuneScape', 'First click the FIRST digit.']));
        await still('keypad');
        await enter('2480');
        await enter('2480');
        expect(await open()).toBe(SETTINGS);
        await still('pending');
        const lines = await words();
        expect(lines).toEqual(expect.arrayContaining(['PIN set in 7 days', "Cancel the PIN that's pending"]));
        expect(lines).not.toContain('Change your recovery delay');
        expect(JSON.stringify(Object.values(pin()))).not.toContain('"2480"');
        await useBooth();
        expect(await open()).toBe(BANK);
    });

    it('then guards the bank until it is entered, once in each login', async () => {
        pin().startsAt = Date.now() - 1;
        await logInAgain();
        await useBooth();
        expect(await open()).toBe(KEYPAD);
        const heard = listen(time);
        await enter('1111');
        expect(await open()).toBeNull();
        expect(heard.splice(0).map(({ id }) => id)).toEqual([PIN_WRONG]);
        await useBooth();
        heard.splice(0);
        await enter('2480');
        expect(await open()).toBe(BANK);
        expect(heard.splice(0).map(({ id }) => id)).toEqual([PIN_RIGHT]);
        expect(await told()).toContain('You have correctly entered your PIN.');
        await useBooth();
        expect(await open()).toBe(BANK);
        await askForSettings();
        await still('set');
        expect(await words()).toEqual(
            expect.arrayContaining(['PIN set', 'Change your PIN', 'Delete your PIN', 'Change your recovery delay']),
        );
    });

    it('is changed at once, unless the two entries differ', async () => {
        const change = async (first: string, second: string): Promise<void> => {
            await press('Change your PIN');
            await press('Yes, I really want to do that.');
            await enter(first);
            await enter(second);
        };
        await change('1357', '1358');
        expect((await words()).join(' ')).toContain('Those two PINs were not the same.');
        await change('1357', '1357');
        expect(await words()).toContain('PIN set');
        await logInAgain();
        await useBooth();
        await enter('1357');
        expect(await open()).toBe(BANK);
    });

    it('is asked about at the first visit of a login while it waits, as on film', async () => {
        const inUse = { ...pin() };
        const question = 'A PIN will be set on your bank account in another 2 days.';
        const [yes, no] = ['Yes, I asked for this. I want this PIN.', "No, I didn't ask for this. Cancel it."];
        pin().startsAt = Date.now() + 1.5 * DAY;
        await logInAgain();
        await useBooth();
        await still('pending-question');
        expect(await words()).toEqual(expect.arrayContaining([question, yes, no]));
        expect((await words()).filter(line => /^(Set a|Change your PIN|Delete|Cancel the)/.test(line))).toEqual([]);
        await press(yes);
        expect(await open()).toBe(BANK);
        expect(await told()).toContain('Your PIN is still pending.');
        await useBooth();
        expect(await open()).toBe(BANK);

        await logInAgain();
        await useBooth();
        await press(no);
        expect(await words()).toContain('No PIN set');
        await press('Set a PIN');
        expect(await words()).toEqual(expect.arrayContaining(['Do you really wish to do that?', 'No, forget I asked.']));
        self().savedMetadata.bankPin = inUse;
        await logInAgain();
        await useBooth();
        await enter('1357');
        expect(await open()).toBe(BANK);
    });

    it('is deleted at once by who knows it, and a new one can be cancelled before it starts', async () => {
        await askForSettings();
        await press('Delete your PIN');
        await press('No, forget I asked.');
        expect(await words()).toContain('PIN set');
        await press('Delete your PIN');
        await press('Yes, I really want to do that.');
        expect(await words()).toContain('No PIN set');
        await press('Set a PIN');
        await press('Yes, I really want to do that.');
        await enter('2480');
        await enter('2480');
        await logInAgain();
        await askForSettings();
        await press("Cancel the PIN that's pending");
        expect(await words()).toContain('No PIN set');
        // Set once more, and in use, for what follows
        await press('Set a PIN');
        await press('Yes, I really want to do that.');
        await enter('2480');
        await enter('2480');
        pin().startsAt = Date.now() - 1;
    });

    it('that is forgotten goes after the recovery delay, unless it is entered first', async () => {
        await logInAgain();
        await useBooth();
        await press("I don't know it.");
        expect(pin().deleteAt - Date.now()).toBeGreaterThan(6.9 * DAY);
        await useBooth();
        expect(await words()).toContain('YOUR PIN WILL BE DELETED IN 7 DAYS');
        await still('deleting');
        await enter('2480');
        expect(await open()).toBe(SETTINGS);
        expect(pin().deleteAt).toBeUndefined();

        await logInAgain();
        await useBooth();
        await press("I don't know it.");
        pin().deleteAt = Date.now() - 1;
        await useBooth();
        expect(await open()).toBe(BANK);
        await askForSettings();
        expect(await words()).toContain('No PIN set');
    });
});
