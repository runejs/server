/**
 * When the director wakes a seat. A seat is woken when its work changes: a new frontier, a new staged beat, a new
 * signal. The same work is not announced again every pass, or a frontier left open would wake its game master every
 * minute; it is repeated only after a long while, in case the first wake went unread.
 */

/** The least time between two wakes of one seat, whatever changed. */
export const WAKE_GAP_MS = 60_000;

/** How long unchanged work waits before it is announced again. */
export const REPEAT_UNCHANGED_MS = 15 * 60_000;

export interface LastWake {
    at: number;
    /** What the seat was told about: a signature of its work, such as the open frontiers' ids. */
    work: string;
}

export const shouldWake = (last: LastWake | undefined, work: string, now: number): boolean => {
    if (!last) {
        return true;
    }
    const since = now - last.at;
    if (since < WAKE_GAP_MS) {
        return false;
    }
    return work !== last.work || since >= REPEAT_UNCHANGED_MS;
};
