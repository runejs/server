import { widgets } from '@engine/config/config-handler';
import { random, randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import {
    type BankPin,
    PIN_LENGTH,
    type PinState,
    daysUntil,
    deletePin,
    enterPin,
    forgetPin,
    newBankPin,
    pinState,
    secondsLocked,
    setPin,
} from './bank-pin';

/**
 * The bank PIN's two screens, the keypad (13) and the settings (14). What they say and show is from players'
 * screenshots of 19 August 2006 (runescape.wiki, the first versions of "File:Bank PIN interface.png" and "File:Bank PIN
 * settings.png") and from the screens' own texts in the 435's cache. A line marked UNVERIFIED (FD-5) has neither: the
 * wording is ours, and a page or a video of 2006 showing it would settle it.
 */
const KEYPAD = widgets.bank.pinKeypadWidget.widgetId;
const SETTINGS = widgets.bank.pinSettingsWidget.widgetId;

const keypad = {
    /** The ten buttons, and the number written on each. */
    buttons: 100,
    numbers: 110,
    entered: 140,
    instruction: 147,
    forgotten: 148,
    exit: 149,
    title: 150,
    which: 151,
};
const settings = {
    messages: { first: 121, count: 12 },
    status: 174,
    delay: 176,
    confirm: { layer: 236, title: 178, yes: 241, no: 246, close: 253 },
    setPin: 146,
    delayWithoutPin: 147,
    changePin: 148,
    deletePin: 149,
    delayWithPin: 150,
    cancelPending: 151,
};
const CHOICES = [
    settings.setPin,
    settings.delayWithoutPin,
    settings.changePin,
    settings.deletePin,
    settings.delayWithPin,
    settings.cancelPending,
];
/** The buttons the settings show in each state; the cache lays each set out for itself. */
const CHOICES_IN: Record<PinState, number[]> = {
    none: [settings.setPin, settings.delayWithoutPin],
    pending: [settings.cancelPending],
    set: [settings.changePin, settings.deletePin, settings.delayWithPin],
    // Never shown: entering the PIN to get here calls the deletion off
    deleting: [],
};

/** How far a number wanders from its place at the foot of its button, as the screenshot has them. */
const WANDER = { right: 45, up: 42 };

/** The first is on the screenshot; the other three are on a player's film of 8 September 2006 (WBCLlsh-s_c, 3:52 to 4:00). */
const WHICH_DIGIT = [
    'First click the FIRST digit.',
    'Now click the SECOND digit.',
    'Time for the THIRD digit.',
    'Finally, the FOURTH digit.',
];

const REMINDER = [
    'Customers are reminded',
    'that they should NEVER',
    'tell anyone their Bank',
    'PINs or passwords, nor',
    'should they ever enter',
    'their PINs on any website',
    'form.',
    '',
    'Have you read the PIN',
    'guide on the website?',
];

/** The keypad as one player has it open: which number each button shows, and what the finished PIN is for. */
interface Entry {
    layout: number[];
    digits: string;
    instruction: string;
    done: (digits: string) => void;
}

const entries = new WeakMap<Player, Entry>();
/** The players who have entered their PIN: until they log out, as the player object lasts no longer. */
const unlocked = new WeakSet<Player>();
/** The question a player has before them, by what each answer does. */
const confirming = new WeakMap<Player, { yes: () => void; no: () => void }>();
/** The players who have said that the PIN on its way is theirs: until they log out. */
const vouched = new WeakSet<Player>();

interface Question {
    title: string;
    yes: string;
    no: string;
}
/** The cache's own words. */
const REALLY: Question = {
    title: 'Do you really wish to do that?',
    yes: 'Yes, I really want to do that.',
    no: 'No, forget I asked.',
};

const pinOf = (player: Player): BankPin => (player.savedMetadata.bankPin ??= newBankPin());
/** Without making a record for a player who has never looked at their PIN settings. */
const stateOf = (player: Player): PinState => (player.savedMetadata.bankPin ? pinState(pinOf(player), Date.now()) : 'none');
const plural = (count: number, unit: string): string => `${count} ${unit}${count === 1 ? '' : 's'}`;

const text = (player: Player, screen: number, child: number, line: string): void =>
    player.outgoingPackets.updateWidgetString(screen, child, line);
/** Off the screen: the client hides whole layers only, and a text left in place would still take clicks. */
const AWAY = 1000;
const show = (player: Player, screen: number, child: number, shown: boolean): void =>
    player.outgoingPackets.moveWidgetChild(screen, child, 0, shown ? 0 : AWAY);
const isOpen = (player: Player, screen: number): boolean => player.interfaceState.widgetOpen('screen', screen);

/** Deals the numbers out anew and lets each settle anywhere on its button, as after every click in 2006. */
const shuffle = (player: Player, entry: Entry): void => {
    entry.layout = Array.from({ length: 10 }, (_, digit) => ({ digit, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ digit }) => digit);
    entry.layout.forEach((digit, button) => {
        text(player, KEYPAD, keypad.numbers + button, String(digit));
        player.outgoingPackets.moveWidgetChild(
            KEYPAD,
            keypad.numbers + button,
            randomBetween(0, WANDER.right),
            -randomBetween(0, WANDER.up),
        );
    });
};

const drawKeypad = (player: Player, entry: Entry): void => {
    const { deleteAt } = pinOf(player);
    text(
        player,
        KEYPAD,
        keypad.title,
        deleteAt === undefined
            ? 'Bank of RuneScape'
            : `YOUR PIN WILL BE DELETED IN ${plural(daysUntil(deleteAt, Date.now()), 'day').toUpperCase()}`,
    );
    text(player, KEYPAD, keypad.instruction, entry.instruction);
    text(player, KEYPAD, keypad.which, WHICH_DIGIT[entry.digits.length]);
    for (let place = 0; place < PIN_LENGTH; place++) {
        text(player, KEYPAD, keypad.entered + place, place < entry.digits.length ? '*' : '?');
    }
    // "I don't know it." is for a PIN that is in use
    show(player, KEYPAD, keypad.forgotten, !unlocked.has(player) && ['set', 'deleting'].includes(stateOf(player)));
    shuffle(player, entry);
};

const openKeypad = (player: Player, instruction: string, done: (digits: string) => void): void => {
    const entry: Entry = { layout: [], digits: '', instruction, done };
    entries.set(player, entry);
    player.interfaceState.openWidget(KEYPAD, { slot: 'screen' });
    drawKeypad(player, entry);
};

/**
 * How the keypad answers a PIN, as OSRS records it: the right one 153 of 153 (2746 t59), a wrong one once (782 t15). These are the
 * sounds of old: "Bankpin sounds have been reverted to their original audio" (Jagex, 30 October 2014), and the recordings are later.
 */
const PIN_RIGHT = 'rs:sound/pillory_success';
const PIN_WRONG = 'rs:sound/pillory_wrong';

/**
 * Asks for the player's PIN if it is in use and they have not entered it since logging in, then does `then`. Entering
 * a PIN that was being deleted keeps it, and shows the settings instead (the FAQ).
 */
export const withBankPin = (player: Player, then: () => void): void => {
    const state = stateOf(player);
    if (unlocked.has(player) || state === 'none' || state === 'pending') {
        then();
        return;
    }
    const wait = secondsLocked(pinOf(player), Date.now());
    if (wait > 0) {
        // UNVERIFIED (FD-5)
        player.sendMessage(`Please wait ${plural(wait, 'second')} before you try your PIN again.`);
        return;
    }
    openKeypad(player, 'Please enter your PIN using the buttons below.', digits => {
        const result = enterPin(pinOf(player), digits, Date.now());
        if (result === 'wrong' || result === 'locked') {
            player.interfaceState.closeAllSlots();
            player.playSound(PIN_WRONG);
            // UNVERIFIED (FD-5)
            player.sendMessage('That is not your PIN.');
            return;
        }
        unlocked.add(player);
        // On film: video Jfu4xYO4u9M, 10 January 2007, at 0:13, and nrwz7hOK8mI, 24 December 2006; OSRS the same, recorded
        player.sendMessage('You have correctly entered your PIN.');
        player.playSound(PIN_RIGHT);
        if (result === 'recovered') {
            drawSettings(player);
        } else {
            then();
        }
    });
};

const say = (player: Player, lines: string[]): void => {
    for (let line = 0; line < settings.messages.count; line++) {
        text(player, SETTINGS, settings.messages.first + line, lines[line] ?? '');
    }
};

const drawSettings = (player: Player, message = REMINDER): void => {
    const pin = pinOf(player);
    const state = stateOf(player);
    confirming.delete(player);
    if (!isOpen(player, SETTINGS)) {
        player.interfaceState.openWidget(SETTINGS, { slot: 'screen' });
        // UNVERIFIED (MT-64), heard in no recording and on no film: PIN_pending by Lost City 377 alone.
        player.playSound('rs:sound/pin_pending');
    }
    // The first is on the screenshot; UNVERIFIED (FD-5): the other two
    const status =
        state === 'none'
            ? 'No PIN set'
            : state === 'pending'
              ? `PIN set in ${plural(daysUntil(pin.startsAt!, Date.now()), 'day')}`
              : 'PIN set';
    text(player, SETTINGS, settings.status, status);
    text(player, SETTINGS, settings.delay, `${pin.recoveryDays} days`);
    say(player, message);
    CHOICES.forEach(choice => show(player, SETTINGS, choice, CHOICES_IN[state].includes(choice)));
    showConfirm(player, null);
};

const showConfirm = (player: Player, question: Question | null, cross = false): void => {
    const shown = question !== null;
    if (question) {
        text(player, SETTINGS, settings.confirm.title, question.title);
        text(player, SETTINGS, settings.confirm.yes, question.yes);
        text(player, SETTINGS, settings.confirm.no, question.no);
    }
    player.outgoingPackets.toggleWidgetVisibility(SETTINGS, settings.confirm.layer, !shown);
    player.outgoingPackets.toggleWidgetVisibility(SETTINGS, settings.confirm.close, !cross);
    show(player, SETTINGS, settings.confirm.yes, shown);
    show(player, SETTINGS, settings.confirm.no, shown);
};

/** "Do you really wish to do that?", the screen's own question. UNVERIFIED (FD-5): which buttons ask it. */
const confirm = (player: Player, then: () => void): void => {
    confirming.set(player, { yes: then, no: () => drawSettings(player) });
    showConfirm(player, REALLY);
};

const cancelPending = (player: Player): void => {
    deletePin(pinOf(player));
    // UNVERIFIED (FD-5)
    drawSettings(player, ['Your new PIN has been', 'cancelled.']);
};

/**
 * The bank, past its PIN. While a new one waits to start, the player is asked first whether they asked for it: the FAQ's
 * "occasional reminder". The screen, its words, and that "Yes" opens the bank with the line in the chat are on film (video
 * U_TRFGTfIY0, 9 August 2007, at 2:33); the line alone also on 29 May 2006 (QpWLeZnJpxE, at 2:50). By where things
 * stand it is this interface's question with other words, which no interface has. Closing it opens nothing.
 *
 * UNVERIFIED (FD-5), as no film shows them: that it is asked once a login, and not of a player who set the PIN in this
 * one; what "No" leads to, here the settings, the PIN cancelled; and how the title reads with one day left.
 */
export const openBankPastPin = (player: Player, open: () => void): void =>
    withBankPin(player, () => {
        if (stateOf(player) !== 'pending' || vouched.has(player)) {
            open();
            return;
        }
        // It may start to work while the question stands: then neither answer will do, and the PIN itself is asked for
        const ifPending = (answer: () => void) => () => {
            if (stateOf(player) === 'pending') {
                answer();
            } else {
                openBankPastPin(player, open);
            }
        };
        player.interfaceState.openWidget(SETTINGS, { slot: 'screen' });
        // The settings lie under the question, where their buttons would still take a right click
        CHOICES.forEach(choice => show(player, SETTINGS, choice, false));
        confirming.set(player, {
            yes: ifPending(() => {
                vouched.add(player);
                open();
                player.sendMessage('Your PIN is still pending.');
            }),
            no: ifPending(() => cancelPending(player)),
        });
        showConfirm(
            player,
            {
                title: `A PIN will be set on your bank account in another ${plural(daysUntil(pinOf(player).startsAt!, Date.now()), 'day')}.`,
                yes: 'Yes, I asked for this. I want this PIN.',
                no: "No, I didn't ask for this. Cancel it.",
            },
            true,
        );
    });

export const openPinSettings = (player: Player): void => withBankPin(player, () => drawSettings(player));

/** A new PIN, entered twice (the FAQ). UNVERIFIED (FD-5): the words of the second time, and of the two outcomes. */
const askForNewPin = (player: Player): void =>
    openKeypad(player, 'Please enter your FOUR DIGIT PIN using the buttons below.', first =>
        openKeypad(player, 'Please enter your new PIN once more.', second => {
            if (first !== second) {
                drawSettings(player, ['Those two PINs were', 'not the same.', '', 'Your PIN has not been', 'changed.']);
                return;
            }
            setPin(pinOf(player), first, Date.now());
            unlocked.add(player);
            vouched.add(player);
            drawSettings(
                player,
                stateOf(player) === 'pending'
                    ? ['Your new PIN will start', 'to work in 7 days.', '', 'You can cancel it here', 'until then.']
                    : ['Your PIN has been', 'changed.'],
            );
        }),
    );

/** A button of the settings, if it is one the player can see. */
export const settingsButton = (player: Player, button: number): void => {
    if (!isOpen(player, SETTINGS)) {
        return;
    }
    const confirmed = confirming.get(player);
    if (confirmed) {
        if (button === settings.confirm.yes) {
            confirming.delete(player);
            confirmed.yes();
        } else if (button === settings.confirm.no) {
            confirming.delete(player);
            confirmed.no();
        }
        return;
    }
    const state = stateOf(player);
    if (state === 'set' && !unlocked.has(player)) {
        // It started to work with the settings open: from here on it is asked for, as when they are opened
        openPinSettings(player);
        return;
    }
    if (!CHOICES_IN[state].includes(button)) {
        return;
    }
    const pin = pinOf(player);
    switch (button) {
        case settings.setPin:
        case settings.changePin:
            confirm(player, () => askForNewPin(player));
            break;
        case settings.deletePin:
            confirm(player, () => {
                deletePin(pin);
                // UNVERIFIED (FD-5)
                drawSettings(player, ['Your PIN has been', 'deleted.']);
            });
            break;
        case settings.cancelPending:
            cancelPending(player);
            break;
        case settings.delayWithoutPin:
        case settings.delayWithPin:
            pin.recoveryDays = pin.recoveryDays === 3 ? 7 : 3;
            drawSettings(player);
            break;
    }
};

/** A button of the keypad: a number, "Exit" or "I don't know it.". */
export const keypadButton = (player: Player, button: number): void => {
    const entry = entries.get(player);
    if (!entry || !isOpen(player, KEYPAD)) {
        return;
    }
    if (button === keypad.exit) {
        player.interfaceState.closeAllSlots();
        return;
    }
    if (button === keypad.forgotten) {
        if (unlocked.has(player)) {
            return;
        }
        const pin = pinOf(player);
        forgetPin(pin, Date.now());
        player.interfaceState.closeAllSlots();
        // UNVERIFIED (FD-5)
        player.sendMessage(
            `Your PIN will be deleted in ${plural(daysUntil(pin.deleteAt!, Date.now()), 'day')}. Entering it before then will keep it.`,
        );
        return;
    }
    const digit = entry.layout[button - keypad.buttons];
    if (digit === undefined) {
        return;
    }
    entry.digits += digit;
    if (entry.digits.length < PIN_LENGTH) {
        drawKeypad(player, entry);
        return;
    }
    entries.delete(player);
    entry.done(entry.digits);
};

/** Where the welcome screen says whether the player has a PIN; the login writes that they have none. */
const WELCOME_PIN = 17;

/**
 * At login: the welcome screen's words on the PIN; Lost City has only the line for none. "You have a Bank PIN!", alone,
 * is on film (video VGbhiC1P1ZI, 15 December 2007, at 0:14). UNVERIFIED (FD-5): that it read so in 2006, as that film has a
 * chatbox later than our cache's; and the words while the PIN waits to start.
 */
export const tellOfPinAtLogin = (player: Player): void => {
    const state = stateOf(player);
    if (state === 'none') {
        return;
    }
    if (state !== 'pending') {
        text(player, widgets.welcomeScreen, WELCOME_PIN, '\\nYou have a Bank PIN!');
        return;
    }
    const wait = plural(daysUntil(pinOf(player).startsAt!, Date.now()), 'day');
    text(
        player,
        widgets.welcomeScreen,
        WELCOME_PIN,
        `\\nYour new Bank PIN will start to work in ${wait}.\\nPlease visit a bank if you would like to cancel it.`,
    );
};
