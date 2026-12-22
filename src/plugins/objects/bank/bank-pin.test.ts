import { type BankPin, daysUntil, deletePin, enterPin, forgetPin, newBankPin, pinState, secondsLocked, setPin } from './bank-pin';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_160_000_000_000;

/** A PIN that has been set and has come into use. */
const inUse = (digits = '2480'): BankPin => {
    const pin = newBankPin();
    setPin(pin, digits, NOW - 8 * DAY);
    expect(pinState(pin, NOW)).toBe('set');
    return pin;
};

describe('a bank PIN', () => {
    it('is not there to begin with, with a recovery delay of 3 days', () => {
        expect(newBankPin()).toEqual({ recoveryDays: 3 });
        expect(pinState(newBankPin(), NOW)).toBe('none');
    });

    it('starts to work 7 days after it is set, and can be cancelled until then', () => {
        const pin = newBankPin();
        setPin(pin, '2480', NOW);
        expect(pinState(pin, NOW)).toBe('pending');
        expect(pinState(pin, NOW + 7 * DAY - 1)).toBe('pending');
        expect(daysUntil(pin.startsAt!, NOW)).toBe(7);
        expect(pinState({ ...pin }, NOW + 7 * DAY)).toBe('set');
        deletePin(pin);
        expect(pinState(pin, NOW + 7 * DAY)).toBe('none');
    });

    it('is never kept as its digits', () => {
        expect(Object.values(inUse('2480'))).not.toContain('2480');
        expect(inUse('2480').hash).not.toBe(inUse('2480').hash);
    });

    it('is changed at once when it is known', () => {
        const pin = inUse('2480');
        setPin(pin, '1357', NOW);
        expect(pinState(pin, NOW)).toBe('set');
        expect(enterPin(pin, '2480', NOW)).toBe('wrong');
        expect(enterPin(pin, '1357', NOW)).toBe('right');
    });

    it.each([3, 7] as const)('goes %i days after it is forgotten, by the delay chosen', recoveryDays => {
        const pin = { ...inUse(), recoveryDays };
        forgetPin(pin, NOW);
        forgetPin(pin, NOW + DAY);
        expect(pinState(pin, NOW + recoveryDays * DAY - 1)).toBe('deleting');
        expect(pinState(pin, NOW + recoveryDays * DAY)).toBe('none');
    });

    it('stays when it is remembered in time', () => {
        const pin = inUse('2480');
        forgetPin(pin, NOW);
        expect(enterPin(pin, '2480', NOW + DAY)).toBe('recovered');
        expect(pinState(pin, NOW + 30 * DAY)).toBe('set');
    });

    it('refuses the keypad for longer and longer after wrong PINs, the right one included', () => {
        const pin = inUse('2480');
        const wait = () => {
            expect(enterPin(pin, '0000', NOW)).toBe('wrong');
            const seconds = secondsLocked(pin, NOW);
            pin.lockedUntil = 0;
            return seconds;
        };
        expect([wait(), wait(), wait(), wait(), wait()]).toEqual([0, 10, 15, 600, 600]);
        pin.lockedUntil = NOW + 1000;
        expect(enterPin(pin, '2480', NOW)).toBe('locked');
        expect(enterPin(pin, '2480', NOW + 1000)).toBe('right');
        expect(pin.failures).toBeUndefined();
    });
});
