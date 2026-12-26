import { join } from 'path';

/**
 * Why an option on an item that players can come by does nothing yet (waiting-items.json): under each reason, the items and
 * the option, `rs:cannon_base set-up`. known-dead.json only keeps the count from growing, and most of what it has nobody can
 * get hold of; what a player can hold in their hand has to work, or to have its reason here.
 */
export const WAITING_ITEMS = join('src', 'tools', 'dead-clicks', 'waiting-items.json');

/** The same for the NPCs that stand in the world (waiting-npcs.json), `rs:zealot pickpocket`: all their options but Talk-to. */
export const WAITING_NPCS = join('src', 'tools', 'dead-clicks', 'waiting-npcs.json');

/**
 * And their Talk-to (waiting-talk.json), a list of its own, since so many wait for their quest. Two monks of three once stood silent on
 * Entrana's quay, on the way of a quest that was built, and nothing asked why.
 */
export const WAITING_TALK = join('src', 'tools', 'dead-clicks', 'waiting-talk.json');

/** Talk-to, as the cache spells it for one NPC or another. */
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

/** What fits on a line, as Biome lays the lists out. */
const LINE = 140;

/** The list as a file has it, laid out as Biome would: a trim then changes the lines of what it takes out, and no others. */
export const writtenWaiting = (waiting: Waiting): string => {
    const reasons = Object.entries(waiting).map(([reason, entries], at, { length }) => {
        const start = `    ${JSON.stringify(reason)}: [`;
        const comma = at < length - 1 ? ',' : '';
        const quoted = entries.map(entry => JSON.stringify(entry));
        const line = `${start}${quoted.join(', ')}]${comma}`;
        return line.length <= LINE ? line : `${start}\n${quoted.map(entry => `        ${entry}`).join(',\n')}\n    ]${comma}`;
    });
    return `{\n${reasons.join('\n')}\n}\n`;
};

/** The list without what works by now, and without a reason that has nothing left under it. */
export const stillWaiting = (waiting: Waiting, isDead: (entry: string) => boolean): Waiting =>
    Object.fromEntries(
        Object.entries(waiting)
            .map(([reason, entries]) => [reason, entries.filter(isDead)] as const)
            .filter(([, entries]) => entries.length),
    );
