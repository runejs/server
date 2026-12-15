import { REPEAT_UNCHANGED_MS, WAKE_GAP_MS, shouldWake } from './wake-policy';

describe('when the director wakes a seat', () => {
    const at = 1_000_000;

    test('a seat never woken is woken', () => {
        expect(shouldWake(undefined, 'f1', at)).toBe(true);
    });

    test('the same open frontier does not wake it again a minute later, nor ten minutes later', () => {
        expect(shouldWake({ at, work: 'f1' }, 'f1', at + WAKE_GAP_MS)).toBe(false);
        expect(shouldWake({ at, work: 'f1' }, 'f1', at + 10 * 60_000)).toBe(false);
    });

    test('unchanged work is announced again after the long wait, in case the first wake went unread', () => {
        expect(shouldWake({ at, work: 'f1' }, 'f1', at + REPEAT_UNCHANGED_MS)).toBe(true);
    });

    test('new work wakes it once the short gap has passed, not before', () => {
        expect(shouldWake({ at, work: 'f1' }, 'f1,f2', at + WAKE_GAP_MS - 1)).toBe(false);
        expect(shouldWake({ at, work: 'f1' }, 'f1,f2', at + WAKE_GAP_MS)).toBe(true);
    });
});
