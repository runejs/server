jest.mock('@engine/config/config-handler', () => ({
    widgets: { bank: { pinKeypadWidget: { widgetId: 13 }, pinSettingsWidget: { widgetId: 14 } }, welcomeScreen: 378 },
}));

import type { Player } from '@engine/world/actor/player/player';
import { type BankPin, newBankPin, pinState, setPin } from './bank-pin';
import { openBankPastPin, openPinSettings, settingsButton, tellOfPinAtLogin } from './bank-pin-screens';

const DAY = 24 * 60 * 60 * 1000;
const KEYPAD = 13;
const SETTINGS = 14;
const WELCOME = 378;
const SET_PIN = 146;
const DELETE_PIN = 149;
const TITLE = 178;
const YES = 241;
const NO = 246;
const CANCEL_PENDING = 151;

/** A player who has just logged in, with what their screens are told. */
const loggedIn = (bankPin?: BankPin) => {
    const texts = new Map<string, string>();
    const said: string[] = [];
    let open: number | null = null;
    const player = {
        savedMetadata: bankPin ? { bankPin } : {},
        sendMessage: (line: string) => said.push(line),
        playSound: () => undefined,
        interfaceState: {
            openWidget: (id: number) => (open = id),
            widgetOpen: (_slot: string, id: number) => open === id,
            closeAllSlots: () => (open = null),
        },
        outgoingPackets: {
            updateWidgetString: (screen: number, child: number, line: string) => texts.set(`${screen}:${child}`, line),
            toggleWidgetVisibility: () => undefined,
            moveWidgetChild: () => undefined,
        },
    } as unknown as Player;
    const shows = (child: number) => texts.get(`${SETTINGS}:${child}`);
    return { player, said, shows, screen: () => open, welcome: () => texts.get(`${WELCOME}:17`) };
};
const pinSetDaysAgo = (days: number): BankPin => {
    const pin = newBankPin();
    setPin(pin, '2480', Date.now() - days * DAY);
    return pin;
};

describe("the bank PIN's settings", () => {
    it('ask for a PIN that starts to work while they are open, before anything can be done to it', () => {
        const pin = pinSetDaysAgo(6);
        const { player, screen } = loggedIn(pin);
        openPinSettings(player);
        expect(screen()).toBe(SETTINGS);
        pin.startsAt = Date.now() - 1;
        settingsButton(player, DELETE_PIN);
        expect(screen()).toBe(KEYPAD);
        settingsButton(player, YES);
        expect(pinState(pin, Date.now())).toBe('set');
    });

    it('cancel one that still waits without asking', () => {
        const pin = pinSetDaysAgo(6);
        const { player, screen } = loggedIn(pin);
        openPinSettings(player);
        settingsButton(player, CANCEL_PENDING);
        expect(screen()).toBe(SETTINGS);
        expect(pinState(pin, Date.now())).toBe('none');
    });
});

describe('the bank, while a new PIN waits to start (on film, 9 August 2007)', () => {
    const visit = (daysAgo: number | null) => {
        const pin = daysAgo === null ? undefined : pinSetDaysAgo(daysAgo);
        const visitor = loggedIn(pin);
        const opened = jest.fn();
        const openBank = () => openBankPastPin(visitor.player, opened);
        openBank();
        return { ...visitor, pin: pin!, opened, openBank };
    };

    it('asks first whether the player asked for it', () => {
        const { shows, screen, opened, said } = visit(5);
        expect(screen()).toBe(SETTINGS);
        expect([TITLE, YES, NO].map(shows)).toEqual([
            'A PIN will be set on your bank account in another 2 days.',
            'Yes, I asked for this. I want this PIN.',
            "No, I didn't ask for this. Cancel it.",
        ]);
        expect(opened).not.toHaveBeenCalled();
        expect(said).toEqual([]);
    });

    it('opens on yes, with the line in the chat, and does not ask again before the next login', () => {
        const { player, opened, openBank, said, pin } = visit(5);
        settingsButton(player, YES);
        expect(opened).toHaveBeenCalledTimes(1);
        expect(said).toEqual(['Your PIN is still pending.']);
        openBank();
        expect(opened).toHaveBeenCalledTimes(2);
        expect(said).toHaveLength(1);
        expect(pinState(pin, Date.now())).toBe('pending');
    });

    it('cancels the PIN on no, and stays shut', () => {
        const { player, opened, pin, screen } = visit(5);
        settingsButton(player, NO);
        expect(pinState(pin, Date.now())).toBe('none');
        expect(opened).not.toHaveBeenCalled();
        expect(screen()).toBe(SETTINGS);
    });

    it.each([
        ['yes', YES],
        ['no', NO],
    ])('asks for the PIN itself when it starts before the answer, %s', (_, answer) => {
        const { player, opened, pin, screen } = visit(5);
        pin.startsAt = Date.now() - 1;
        settingsButton(player, answer);
        expect(screen()).toBe(KEYPAD);
        expect(opened).not.toHaveBeenCalled();
        expect(pinState(pin, Date.now())).toBe('set');
    });

    it('opens at once for a player with no PIN', () => {
        expect(visit(null).opened).toHaveBeenCalledTimes(1);
    });

    it("gives the settings' own question its own words back", () => {
        const { player, shows, pin } = visit(5);
        settingsButton(player, NO);
        expect(pin.hash).toBeUndefined();
        settingsButton(player, SET_PIN);
        expect(shows(TITLE)).toBe('Do you really wish to do that?');
        expect(shows(YES)).toBe('Yes, I really want to do that.');
        expect(shows(NO)).toBe('No, forget I asked.');
    });
});

describe('the welcome screen', () => {
    it('is left as the login writes it for a player with no PIN', () => {
        const { player, said, welcome } = loggedIn();
        tellOfPinAtLogin(player);
        expect(welcome()).toBeUndefined();
        expect(said).toEqual([]);
        expect(player.savedMetadata.bankPin).toBeUndefined();
    });

    it('says that there is one, or when it starts', () => {
        const inUse = loggedIn(pinSetDaysAgo(8));
        tellOfPinAtLogin(inUse.player);
        expect(inUse.welcome()).toBe('\\nYou have a Bank PIN!');

        const waiting = loggedIn(pinSetDaysAgo(5));
        tellOfPinAtLogin(waiting.player);
        expect(waiting.welcome()).toContain('will start to work in 2 days.');
        expect([...inUse.said, ...waiting.said]).toEqual([]);
    });
});
