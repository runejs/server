jest.mock('@engine/config/config-handler', () => ({
    widgets: { bank: { pinKeypadWidget: { widgetId: 13 }, pinSettingsWidget: { widgetId: 14 } }, welcomeScreen: 378 },
}));

import type { Player } from '@engine/world/actor/player/player';
import { type BankPin, newBankPin, pinState, setPin } from './bank-pin';
import { openPinSettings, settingsButton, tellOfPinAtLogin } from './bank-pin-screens';

const DAY = 24 * 60 * 60 * 1000;
const KEYPAD = 13;
const SETTINGS = 14;
const WELCOME = 378;
const DELETE_PIN = 149;
const YES = 241;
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
    return { player, said, screen: () => open, welcome: () => texts.get(`${WELCOME}:17`) };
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
        expect(inUse.welcome()).toContain('You have a Bank PIN.');
        expect(inUse.said).toEqual([]);

        const waiting = loggedIn(pinSetDaysAgo(5));
        tellOfPinAtLogin(waiting.player);
        expect(waiting.welcome()).toContain('will start to work in 2 days.');
        expect(waiting.said).toHaveLength(1);
    });
});
