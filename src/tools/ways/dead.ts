import { join } from 'path';
import type { Tile } from '../dead-clicks/places';
import { type Waiting, stillWaiting, withoutReason } from '../dead-clicks/waiting';
import type { Journey, WayOf } from './journey';

/**
 * Why a door, a ladder, a gate or a cave mouth that a player can stand beside does nothing (waiting-ways.json): under each
 * reason, the object and its option, `4493 climb-up`. known-dead.json has them among thousands of others, most of them where
 * nobody comes; what bars a player's way has to work, or somebody has to have written here why it does not.
 */
/**
 * The doors that stay shut for the stand-in (shut-doors.json), by object id under what is the matter with them: those that open to
 * a key, a lever or a second player, which the walk goes through, and those that open to nobody, which it does not.
 */
export const SHUT_DOORS = join('src', 'tools', 'ways', 'shut-doors.json');
export type ShutDoors = Record<'opens' | 'stays shut', Record<string, number[]>>;

export const doorsIn = (doors: Record<string, number[]>): Set<number> => new Set(Object.values(doors).flat());

/** The doors that answered and stayed shut, and that the list has under neither. */
export const shutWithoutReason = (shut: Journey['shut'], known: ShutDoors): Journey['shut'] => {
    const named = new Set([...doorsIn(known.opens), ...doorsIn(known['stays shut'])]);
    return shut.filter(({ placed }) => !named.has(placed.object.objectId));
};

export const WAITING_WAYS = join('src', 'tools', 'ways', 'waiting-ways.json');

const keyOf = ({ placed }: WayOf): string => String(placed.object.objectId);
const entryOf = (way: WayOf): string => `${keyOf(way)} ${way.option}`;

/** The dead ways without a reason, each with what it is called and where one stands, for a person to go and look. */
export const deadWithoutReason = (dead: WayOf[], waiting: Waiting): string[] => {
    const left = new Set(
        withoutReason(
            dead.map(way => ({ key: keyOf(way), option: way.option })),
            waiting,
        ),
    );
    return inWords(
        dead.filter(way => left.has(entryOf(way))),
        way => `${entryOf(way)} (${way.name})`,
    );
};

/** The reasons for what is still dead and still within a player's reach. */
export const waysWaiting = (waiting: Waiting, dead: WayOf[]): Waiting => {
    const now = new Set(dead.map(entryOf));
    return stillWaiting(waiting, entry => now.has(entry));
};

const tileInWords = ({ x, y, level }: Tile): string => `${x}, ${y}, ${level}`;

/** One line for each kind, with where the first of them stands and how many more there are. */
export const inWords = <T extends WayOf>(ways: T[], name: (way: T) => string): string[] => {
    const kinds = new Map<string, T[]>();
    for (const way of ways) {
        const kind = name(way);
        kinds.set(kind, [...(kinds.get(kind) ?? []), way]);
    }
    return [...kinds]
        .map(([kind, [first, ...more]]) => `${kind} at ${tileInWords(first.placed.at)}${more.length ? `, and ${more.length} more` : ''}`)
        .sort((one, other) => one.localeCompare(other, 'en', { numeric: true }));
};
