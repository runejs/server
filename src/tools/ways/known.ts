import { join } from 'path';
import type { Tile } from '../dead-clicks/places';
import type { Standing } from './standing';

/**
 * What stands where no player can get, and why that is so (known-unreached.json): a reason, the map squares it holds for, and
 * what stands in each. `npm run ways:check` fails on anything that is not in it, even in a square that is shut: a lair built
 * behind a door that nobody opens is just what it is for.
 *
 * A reason that is a quest begins with `quest: ` and its name. When the quest has been built, a reason is no reason any more.
 */
export type Known = Record<string, Record<string, string[]>>;

export const KNOWN_UNREACHED = join('src', 'tools', 'ways', 'known-unreached.json');

const QUEST = 'quest: ';

export const squareOf = ({ x, y }: Tile): string => `${x >> 6}_${y >> 6}`;

/** A heading is the square and, for the reader, the place: `53_55 Slayer Tower`. */
const squareIn = (heading: string): string => heading.split(' ')[0];

const entriesOf = (known: Known): { reason: string; heading: string; key: string }[] =>
    Object.entries(known).flatMap(([reason, squares]) =>
        Object.entries(squares).flatMap(([heading, keys]) => keys.map(key => ({ reason, heading, key }))),
    );

const idOf = (square: string, key: string): string => `${square} ${key}`;

/** The ones the list does not have, one of each kind in a square. */
export const newOnes = (unreached: Standing[], known: Known): Standing[] => {
    const seen = new Set(entriesOf(known).map(({ heading, key }) => idOf(squareIn(heading), key)));
    return unreached.filter(({ key, at }) => {
        const id = idOf(squareOf(at), key);
        return !seen.has(id) && !!seen.add(id);
    });
};

const listOf = (entries: { reason: string; heading: string; key: string }[]): Known => {
    const list: Known = {};
    const inOrder = (one: string, other: string): number => one.localeCompare(other, 'en', { numeric: true });
    for (const reason of [...new Set(entries.map(entry => entry.reason))].sort(inOrder)) {
        const here = entries.filter(entry => entry.reason === reason);
        list[reason] = {};
        for (const heading of [...new Set(here.map(entry => entry.heading))].sort(inOrder)) {
            list[reason][heading] = [...new Set(here.filter(entry => entry.heading === heading).map(({ key }) => key))].sort(inOrder);
        }
    }
    return list;
};

/** The list without what a player gets to by now, or is gone. */
export const trimmed = (known: Known, unreached: Standing[]): Known => {
    const still = new Set(unreached.map(({ key, at }) => idOf(squareOf(at), key)));
    return listOf(entriesOf(known).filter(({ heading, key }) => still.has(idOf(squareIn(heading), key))));
};

/** The list with these put in for one reason. A square that already has a place for its name keeps it. */
export const extended = (known: Known, added: Standing[], reason: string): Known => {
    const entries = entriesOf(known);
    const headings = new Map(entries.map(({ heading }) => [squareIn(heading), heading]));
    return listOf([...entries, ...added.map(({ key, at }) => ({ reason, heading: headings.get(squareOf(at)) ?? squareOf(at), key }))]);
};

export const count = (known: Known): number => entriesOf(known).length;

/** The reasons that are quests the server has by now: their places should be open to who has done them. */
export const questsBuilt = (known: Known, built: string[]): string[] => {
    const names = new Set(built.map(name => name.toLowerCase()));
    return Object.keys(known).filter(reason => reason.startsWith(QUEST) && names.has(reason.slice(QUEST.length).toLowerCase()));
};

/** One square a line, so that two branches that each shorten the list seldom touch the same one. */
export const written = (known: Known): string => {
    const squares = (reason: string): string =>
        Object.entries(known[reason])
            .map(([heading, keys]) => `        ${JSON.stringify(heading)}: ${JSON.stringify(keys)}`)
            .join(',\n');
    return `{\n${Object.keys(known)
        .map(reason => `    ${JSON.stringify(reason)}: {\n${squares(reason)}\n    }`)
        .join(',\n')}\n}\n`;
};
