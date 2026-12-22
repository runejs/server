import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * The rules of a bank PIN, from Jagex's own Bank PIN FAQ as it stood on 8 February 2006
 * (web.archive.org/web/20060208023716/http://www.runescape.com/lang/en/aff/runescape/faq/bankpinfaq.ws):
 * a new PIN waits 7 days and can be cancelled meanwhile; one that is forgotten is deleted after the recovery delay the
 * player chose, 3 days or 7, unless it is entered first; one that is known is changed or deleted at once.
 */
export interface BankPin {
    /** The PIN, salted and hashed: set or on its way. Never the digits. */
    hash?: string;
    /** When a new PIN starts to work, in epoch milliseconds; absent once it does. */
    startsAt?: number;
    /** When a forgotten PIN goes, in epoch milliseconds. */
    deleteAt?: number;
    recoveryDays: RecoveryDays;
    /** Wrong entries since the last right one, and until when the next is refused. */
    failures?: number;
    lockedUntil?: number;
}

export type RecoveryDays = 3 | 7;
export type PinState = 'none' | 'pending' | 'set' | 'deleting';

export const PIN_LENGTH = 4;
const DAY = 24 * 60 * 60 * 1000;
const DAYS_BEFORE_IT_STARTS = 7;

/**
 * How long the keypad is refused after a wrong PIN, by how many in a row.
 * UNVERIFIED (FD-5): both wikis' "Bank PIN" (10 seconds after two, 15 after three, 10 minutes after four), undated;
 * the FAQ of 2006 is silent. A page or a video of 2006 would settle it.
 */
const LOCKOUTS: readonly number[] = [0, 0, 10_000, 15_000, 600_000];

/** 3 days until the player chooses otherwise, as a player's screen of 19 August 2006 shows it with no PIN set. */
export const newBankPin = (): BankPin => ({ recoveryDays: 3 });

const SALT_BYTES = 16;
/** Cheap on purpose: it runs in the game's tick, and no cost protects ten thousand possible PINs. */
const HASH_COST = { N: 1024 };
const hashed = (pin: string, salt: string): string => scryptSync(pin, salt, 32, HASH_COST).toString('hex') + salt;

export const matches = ({ hash }: BankPin, pin: string): boolean =>
    hash !== undefined && timingSafeEqual(Buffer.from(hashed(pin, hash.slice(64))), Buffer.from(hash));

/** What the PIN is now, after anything that fell due has happened. */
export const pinState = (pin: BankPin, now: number): PinState => {
    if (pin.startsAt !== undefined && pin.startsAt <= now) {
        delete pin.startsAt;
    }
    if (pin.deleteAt !== undefined && pin.deleteAt <= now) {
        deletePin(pin);
    }
    if (pin.hash === undefined) {
        return 'none';
    }
    if (pin.startsAt !== undefined) {
        return 'pending';
    }
    return pin.deleteAt !== undefined ? 'deleting' : 'set';
};

/** Days left until a time, counting a day begun as a day. */
export const daysUntil = (time: number, now: number): number => Math.max(1, Math.ceil((time - now) / DAY));

/** A new PIN: at once in place of one the player has just entered, else after 7 days. */
export const setPin = (pin: BankPin, digits: string, now: number): void => {
    const replacing = pinState(pin, now) === 'set';
    pin.hash = hashed(digits, randomBytes(SALT_BYTES).toString('hex'));
    if (!replacing) {
        pin.startsAt = now + DAYS_BEFORE_IT_STARTS * DAY;
    }
};

/** Takes the PIN off: one that is known, one on its way, or a forgotten one whose time has come. */
export const deletePin = (pin: BankPin): void => {
    delete pin.hash;
    delete pin.startsAt;
    delete pin.deleteAt;
    delete pin.failures;
    delete pin.lockedUntil;
};

/** "I don't know it.": the PIN goes after the recovery delay. Asking again does not start the delay anew. */
export const forgetPin = (pin: BankPin, now: number): void => {
    pin.deleteAt ??= now + pin.recoveryDays * DAY;
};

/** Seconds until the keypad takes a PIN again; 0 when it does. */
export const secondsLocked = ({ lockedUntil }: BankPin, now: number): number => Math.max(0, Math.ceil(((lockedUntil ?? 0) - now) / 1000));

/**
 * A PIN entered on the keypad. The right one also calls off a deletion, as the FAQ has it: `recovered` then, and the
 * player is shown the settings.
 */
export const enterPin = (pin: BankPin, digits: string, now: number): 'right' | 'recovered' | 'wrong' | 'locked' => {
    if (secondsLocked(pin, now) > 0) {
        return 'locked';
    }
    if (!matches(pin, digits)) {
        pin.failures = (pin.failures ?? 0) + 1;
        pin.lockedUntil = now + LOCKOUTS[Math.min(pin.failures, LOCKOUTS.length - 1)];
        return 'wrong';
    }
    delete pin.failures;
    delete pin.lockedUntil;
    if (pin.deleteAt === undefined) {
        return 'right';
    }
    delete pin.deleteAt;
    return 'recovered';
};
