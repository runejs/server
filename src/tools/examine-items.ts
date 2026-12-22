import { readFileSync, writeFileSync } from 'fs';
import { walk } from './npc-combat-import';

/** A line that is an entry's examine and nothing else, as the item configs are written. */
const EXAMINE = /^( *)"examine": ("(?:[^"\\]|\\.)*")(,?)$/;

export interface ItemExamines {
    set: number;
    takenOut: number;
}

/** The item each examine of a config file belongs to, in the order they are written; null for a preset's or anything else's. */
const ownersOf = (value: unknown, path: (string | number)[] = [], root = value): (string | null)[] => {
    if (typeof value !== 'object' || value === null) {
        return [];
    }
    return Object.entries(value).flatMap(([name, inner]) => {
        if (name !== 'examine' || typeof inner !== 'string') {
            return ownersOf(inner, [...path, name], root);
        }
        const [key, part, at] = path;
        if (key === 'presets' || (path.length !== 1 && !(path.length === 3 && part === 'variations'))) {
            return [null];
        }
        const suffix =
            path.length === 3 ? (root as Record<string, { variations: { suffix: string }[] }>)[key].variations[Number(at)].suffix : null;
        return [suffix === null ? String(key) : `${key}:${suffix}`];
    });
};

/**
 * Sets the `examine` of the game's own items, variations among them, in their configs to the text given for each, by id, and
 * takes it out where there is none. Only those lines of a file change. A config with no examine is left so, as the data file
 * answers for it; so are presets, and an item that is none of the registry's.
 */
export const setItemExamines = (
    dir: string,
    idOf: (key: string) => number | undefined,
    texts: ReadonlyMap<number, string>,
): ItemExamines => {
    const done: ItemExamines = { set: 0, takenOut: 0 };
    for (const file of walk(dir, '.json')) {
        const written = readFileSync(file, 'utf8');
        const owners = ownersOf(JSON.parse(written));
        const lines = written.split('\n');
        if (lines.filter(line => EXAMINE.test(line)).length !== owners.length) {
            throw new Error(`${file} has an examine that is not on a line of its own.`);
        }
        const kept: string[] = [];
        for (const line of lines) {
            const found = line.match(EXAMINE);
            const owner = found ? owners.shift() : null;
            const id = owner ? idOf(owner) : undefined;
            if (!found || id === undefined) {
                kept.push(line);
                continue;
            }
            const [, indent, old, comma] = found;
            const text = texts.get(id);
            if (text === undefined) {
                done.takenOut++;
                if (!comma) {
                    // The entry's last line: the one before it is the last now
                    kept[kept.length - 1] = kept[kept.length - 1].replace(/,$/, '');
                }
                continue;
            }
            const now = JSON.stringify(text);
            done.set += now === old ? 0 : 1;
            kept.push(`${indent}"examine": ${now}${comma}`);
        }
        const result = kept.join('\n');
        if (result !== written) {
            JSON.parse(result);
            writeFileSync(file, result);
        }
    }
    return done;
};
