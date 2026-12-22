import { join } from 'path';

/**
 * The dead clicks everybody knows of (known-dead.json): options on the map's objects, the spawned NPCs and the items that
 * nothing answers yet. `npm run clicks:check` fails on one that is not among them, so none is added unnoticed. The whole
 * map is in it, whether players get there or not: the map does not change, so the list only gets shorter.
 */
export const KNOWN_DEAD = join('src', 'tools', 'dead-clicks', 'known-dead.json');

export const KINDS = ['objects', 'npcs', 'items'] as const;
export type Kind = (typeof KINDS)[number];

/** For each kind, `<name>: <option>` and what has it: object ids, NPC and item keys. The name is for the reader only. */
export type KnownDead = Record<Kind, Record<string, (string | number)[]>>;

export interface Dead {
    kind: Kind;
    id: string | number;
    name: string;
    option: string;
}

const optionOf = (heading: string): string => heading.slice(heading.lastIndexOf(': ') + 2);
const keyOf = (kind: Kind, id: string | number, option: string): string => `${kind}|${id}|${option}`;

const keysOf = (known: KnownDead): Set<string> =>
    new Set(
        KINDS.flatMap(kind => Object.entries(known[kind]).flatMap(([heading, ids]) => ids.map(id => keyOf(kind, id, optionOf(heading))))),
    );

/** The dead ones the list does not have, in words, for a test to show. */
export const notKnown = (dead: Dead[], known: KnownDead): string[] => {
    const keys = keysOf(known);
    return [
        ...new Set(
            dead
                .filter(({ kind, id, option }) => !keys.has(keyOf(kind, id, option)))
                .map(({ kind, id, name, option }) => `${kind} ${id} (${name}): ${option}`),
        ),
    ].sort();
};

/** The list without what is answered by now: nothing is added, and with nothing to take out it is the list as it was. */
export const trimmed = (known: KnownDead, isDead: (kind: Kind, id: string | number, option: string) => boolean): KnownDead => {
    const kept = (kind: Kind): Record<string, (string | number)[]> =>
        Object.fromEntries(
            Object.entries(known[kind])
                .map(([heading, ids]) => [heading, ids.filter(id => isDead(kind, id, optionOf(heading)))] as const)
                .filter(([, ids]) => ids.length),
        );
    return { objects: kept('objects'), npcs: kept('npcs'), items: kept('items') };
};

const inOrder = (a: string | number, b: string | number): number =>
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : 1;

/** The list with the dead ones it did not have, each under its name and option. */
export const extended = (known: KnownDead, dead: Dead[]): KnownDead => {
    const keys = keysOf(known);
    const list: KnownDead = JSON.parse(JSON.stringify(known));
    for (const { kind, id, name, option } of dead) {
        const key = keyOf(kind, id, option);
        if (!keys.has(key)) {
            keys.add(key);
            (list[kind][`${name}: ${option}`] ??= []).push(id);
        }
    }
    for (const kind of KINDS) {
        list[kind] = Object.fromEntries(
            Object.entries(list[kind])
                .sort(([a], [b]) => (a < b ? -1 : 1))
                .map(([heading, ids]) => [heading, ids.sort(inOrder)]),
        );
    }
    return list;
};

/** One heading a line, so that two branches that each shorten the list seldom touch the same one. */
export const written = (known: KnownDead): string => {
    const lines = (kind: Kind): string =>
        Object.entries(known[kind])
            .map(([heading, ids]) => `        ${JSON.stringify(heading)}: ${JSON.stringify(ids)}`)
            .join(',\n');
    return `{\n${KINDS.map(kind => `    "${kind}": {\n${lines(kind)}\n    }`).join(',\n')}\n}\n`;
};
