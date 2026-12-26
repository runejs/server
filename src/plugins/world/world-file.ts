import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import { saveDirectory } from '@engine/world/actor/player/player-data';

/**
 * Files of the world's own: what outlives the server and is no one player's (a duel's outcome, the Party Drop Chest).
 */

/** Kept beside the players' saves, so that a copy of them has it too; in a folder of its own, for every file there is a player's. */
export const worldFile = (name: string): string => join(saveDirectory(), 'world', name);

/** Reads a file of the world's, or gives `none` when there is none. One that cannot be read is an error, never "none". */
export const readWorldFile = <T>(name: string, none: T): T => {
    const file = worldFile(name);
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : none;
};

/** Writes a file of the world's whole: it is there as it was, or as it is now, whenever the server stops. */
export const writeWorldFile = (name: string, content: unknown): void => {
    const file = worldFile(name);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(`${file}.new`, `${JSON.stringify(content, null, 4)}\n`);
    renameSync(`${file}.new`, file);
};
