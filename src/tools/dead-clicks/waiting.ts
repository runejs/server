import { join } from 'path';

/**
 * Why an option on an item that players can come by does nothing yet (waiting-items.json): under each reason, the items and
 * the option, `rs:cannon_base set-up`. known-dead.json only keeps the count from growing, and most of what it has nobody can
 * get hold of; what a player can hold in their hand has to work, or to have its reason here.
 */
export const WAITING_ITEMS = join('src', 'tools', 'dead-clicks', 'waiting-items.json');

export type WaitingItems = Record<string, string[]>;

export interface HeldDead {
    key: string;
    option: string;
}

const entryOf = ({ key, option }: HeldDead): string => `${key} ${option}`;

/** The dead options, among those players can come by, that no reason covers. */
export const withoutReason = (held: HeldDead[], waiting: WaitingItems): string[] => {
    const given = new Set(Object.values(waiting).flat());
    return [...new Set(held.map(entryOf).filter(entry => !given.has(entry)))].sort();
};

/** Entries under more than one reason: only one of them can be true. */
export const givenTwice = (waiting: WaitingItems): string[] => {
    const all = Object.values(waiting).flat();
    return [...new Set(all.filter((entry, i) => all.indexOf(entry) !== i))].sort();
};

/** The list without what works by now, and without a reason that has nothing left under it. */
export const stillWaiting = (waiting: WaitingItems, isDead: (entry: string) => boolean): WaitingItems =>
    Object.fromEntries(
        Object.entries(waiting)
            .map(([reason, entries]) => [reason, entries.filter(isDead)] as const)
            .filter(([, entries]) => entries.length),
    );
