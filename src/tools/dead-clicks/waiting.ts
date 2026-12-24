import { join } from 'path';

/**
 * Why an option on an item that players can come by does nothing yet (waiting-items.json): under each reason, the items and
 * the option, `rs:cannon_base set-up`. known-dead.json only keeps the count from growing, and most of what it has nobody can
 * get hold of; what a player can hold in their hand has to work, or to have its reason here.
 */
export const WAITING_ITEMS = join('src', 'tools', 'dead-clicks', 'waiting-items.json');

/** The same for the NPCs that stand in the world (waiting-npcs.json), `rs:zealot pickpocket`: all their options but Talk-to. */
export const WAITING_NPCS = join('src', 'tools', 'dead-clicks', 'waiting-npcs.json');

/** Talk-to, as the cache spells it for one NPC or another: who has nothing to say yet is a list of its own (npc-talk-coverage.md). */
const TALKING = ['talk-to', 'talk to', 'talk'];
export const isTalk = (option: string): boolean => TALKING.includes(option);

export type Waiting = Record<string, string[]>;

export interface DeadOption {
    key: string;
    option: string;
}

const entryOf = ({ key, option }: DeadOption): string => `${key} ${option}`;

/** The dead options, among those players meet, that no reason covers. */
export const withoutReason = (met: DeadOption[], waiting: Waiting): string[] => {
    const given = new Set(Object.values(waiting).flat());
    return [...new Set(met.map(entryOf).filter(entry => !given.has(entry)))].sort();
};

/** Entries under more than one reason: only one of them can be true. */
export const givenTwice = (waiting: Waiting): string[] => {
    const all = Object.values(waiting).flat();
    return [...new Set(all.filter((entry, i) => all.indexOf(entry) !== i))].sort();
};

/** The list without what works by now, and without a reason that has nothing left under it. */
export const stillWaiting = (waiting: Waiting, isDead: (entry: string) => boolean): Waiting =>
    Object.fromEntries(
        Object.entries(waiting)
            .map(([reason, entries]) => [reason, entries.filter(isDead)] as const)
            .filter(([, entries]) => entries.length),
    );
