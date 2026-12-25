import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import type { Tile } from '../dead-clicks/places';

type Corner = [x: number, y: number, level: number];

/**
 * Where players land who neither walked nor clicked an object or an NPC to get there: a spell, a jewel, a new player's first
 * step. With `from`, they land only once they get to one of those tiles, and by more than one click: a canoe is chosen on its
 * map, a hole is dug, Saniboch is paid before he lets anybody in. `in` is the file or folder that has
 * the tiles they land on, and `quest` the one without which nobody lands there.
 */
export interface Landing {
    in: string;
    from?: Corner[];
    at: Corner[];
    quest?: string;
}

export const LANDINGS = join('src', 'tools', 'ways', 'landings.json');

export const readLandings = (): Record<string, Landing> => JSON.parse(readFileSync(LANDINGS, 'utf8'));

export const toTile = ([x, y, level]: Corner): Tile => ({ x, y, level });

const textOf = (path: string): string =>
    statSync(path).isDirectory()
        ? readdirSync(path, { recursive: true, encoding: 'utf-8' })
              .filter(file => /\.(ts|json)$/.test(file) && !file.endsWith('.test.ts'))
              .map(file => readFileSync(join(path, file), 'utf8'))
              .join('\n')
        : readFileSync(path, 'utf8');

/**
 * The tiles of the list that the content no longer names: moved or taken out, and the list would go on landing players there.
 * An x and its y stand within a line or two of each other, however the content spells a tile.
 */
export const landingsGone = (landings: Record<string, Landing>, read: (path: string) => string = textOf): string[] =>
    Object.entries(landings).flatMap(([name, landing]) => {
        const text = read(landing.in);
        return landing.at
            .filter(([x, y]) => !new RegExp(`\\b${x}\\b\\D{1,30}\\b${y}\\b`).test(text))
            .map(([x, y]) => `${name}: ${landing.in} no longer has ${x}, ${y}`);
    });
