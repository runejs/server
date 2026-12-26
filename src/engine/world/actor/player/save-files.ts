import { createHash, randomUUID } from 'crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { logger } from '@runejs/common';
import { serverConfig } from '@server/game/game-server';

/**
 * The files the players' saves are in: one each, and how many of them are written at once.
 *
 * What goes from one player to another, by whatever way (a trade, the floor, a shop, a killer's spoils), is in two of these files. Written at two moments,
 * a server killed in between has it twice, or not at all. So everybody is written together ({@link writeTogether}), and ONE write decides:
 *
 * 1. each save is written beside the old one, under the number of this round;
 * 2. a small file with the round and its names is put in place. From here on the new ones count, and before it the old ones, all of them;
 * 3. each new one takes the old one's place, and the small file goes.
 *
 * Who finds the small file, at a start or before anything is read or written here, finishes 3 first ({@link finishSaves}), but never over a save that is not the
 * one it was to replace: a server of before these rounds may have run in between, and knows nothing of them, or somebody has put a save back by hand. All
 * of it happens in one turn of the server, so within it nobody sees anything between. Nothing is forced onto the disk (no fsync), as it never was: this is for a server that stops, not for
 * the power going.
 */

/** Where player saves live: the configured path, or the repository default when no config has been loaded. */
export const saveDirectory = (): string => serverConfig?.playerSavePath || join('data', 'saves');

const saveFile = (username: string): string => join(saveDirectory(), `${username.toLowerCase()}.json`);

/** One writing of saves together. */
interface Round {
    round: string;
    names: string[];
    /**
     * What stood in each one's place as the round was written ({@link printOf}): only that may be replaced. By what is in it, and not by a time or a count: a
     * backup put back has a new time, and an older server counts nothing. One that could not be read is not in it, nor is any of a round of before this.
     */
    over?: Record<string, string>;
}
const NO_SAVE = 'none';
/** What tells one state of a player's save from another. */
const printOf = (username: string): string => {
    const file = saveFile(username);
    return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : NO_SAVE;
};
/** Whether somebody has written this player's save since the round was: another server, or a person. */
const writtenSince = (username: string, { over }: Round): boolean => over?.[username] !== undefined && over[username] !== printOf(username);
const besideIt = (username: string, { round }: Round): string => `${saveFile(username)}.${round}.new`;
const LEFT_BESIDE = /\.json\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.new$/;
/** In the folder of the world's own files, for beside the saves every name is a player's. */
const deciding = (): string => join(saveDirectory(), 'world', 'saves-together.json');

/** The rounds that were decided and whose saves are not all in their places yet, the oldest first. */
const unfinished = (): Round[] => {
    if (!existsSync(deciding())) {
        return [];
    }
    const content = readFileSync(deciding(), 'utf8');
    try {
        return JSON.parse(content) as Round[];
    } catch (error) {
        // It is put in place whole, so somebody else has written in it. Aside with it: nobody could be saved or come in while it lies there
        renameSync(deciding(), `${deciding()}.unreadable-${Date.now()}`);
        logger.error(`${deciding()} cannot be read, and is put aside. Saves it had decided may still lie beside their places: ${content}`);
        logger.error(error);
        return [];
    }
};

const putInPlace = (file: string, content: string): void => {
    writeFileSync(`${file}.new`, content);
    renameSync(`${file}.new`, file);
};

/**
 * Puts the saves of the decided rounds in their places, those that are not there yet. What cannot be is still to be done, and counts all the same. One
 * whose place has been written since is put aside.
 * @param justDecided The round that was decided in this very turn: nobody can have written since.
 */
const finish = (justDecided?: string): void => {
    const rounds = unfinished();
    if (!rounds.length) {
        return;
    }
    let whole = true;
    for (const round of rounds) {
        for (const username of round.names) {
            const from = besideIt(username, round);
            if (!existsSync(from)) {
                // In its place since the last try
                continue;
            }
            try {
                if (round.round !== justDecided && writtenSince(username, round)) {
                    const aside = `${saveFile(username)}.${round.round}.passed-over`;
                    renameSync(from, aside);
                    logger.error(
                        `${username}'s save has been written since the one that was to replace it, which is put aside in ${aside}: an older server has run in between, or somebody has put a save back. Whatever they gave or got in the minute before that may be with both, or with neither.`,
                    );
                    continue;
                }
                renameSync(from, saveFile(username));
            } catch (error) {
                whole = false;
                logger.error(`${username}'s save is decided, but cannot be put in its place: it stays in ${from}.`);
                logger.error(error);
            }
        }
    }
    if (whole) {
        // Should it stay, it has nothing left to do
        removeQuietly(deciding());
    }
};

export const finishSaves = (): void => finish();

/** Where a player's save is: in its place, or beside it still if that could not be had. */
const placeOf = (username: string): string => {
    finishSaves();
    const name = username.toLowerCase();
    const waiting = unfinished().filter(({ names }) => names.includes(name));
    const beside = waiting.findLast(round => existsSync(besideIt(name, round)) && !writtenSince(name, round));
    return beside ? besideIt(name, beside) : saveFile(name);
};

export const saveExists = (username: string): boolean => existsSync(placeOf(username));

/** A player's save as it is written, or null where there is none. */
export const readSave = (username: string): string | null => {
    const file = placeOf(username);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
};

/** Writes one player's save alone. False when it could not be, and the old one stays. */
export const writeSave = (username: string, content: string): boolean => {
    try {
        if (placeOf(username) !== saveFile(username)) {
            // The older one beside it would take this one's place later
            return false;
        }
        // In the old one's place whole: a server killed in the middle of writing leaves the save as it was, not half a file
        putInPlace(saveFile(username), content);
        return true;
    } catch (error) {
        logger.error(error);
        return false;
    }
};

/** Writes these saves, by name, all of them or none. */
export const writeTogether = (saves: Map<string, string>): boolean => {
    const names = [...saves.keys()].map(username => username.toLowerCase());
    const round: Round = { round: randomUUID(), names, over: {} };
    try {
        finishSaves();
        for (const name of names) {
            try {
                round.over![name] = printOf(name);
            } catch (error) {
                logger.error(`${saveFile(name)} cannot be read, and will be replaced by whatever it is then.`);
                logger.error(error);
            }
        }
        mkdirSync(dirname(deciding()), { recursive: true });
        for (const [username, content] of saves) {
            writeFileSync(besideIt(username, round), content);
        }
        // Of an older round only those count still that are not in this one
        const older = unfinished().map(each => ({ ...each, names: each.names.filter(name => !names.includes(name)) }));
        putInPlace(deciding(), JSON.stringify([...older.filter(({ names: left }) => left.length), round], null, 4));
    } catch (error) {
        logger.error(`${names.length} saves could not be written together: the ones before them stay.`);
        logger.error(error);
        for (const username of names) {
            removeQuietly(besideIt(username, round));
        }
        return false;
    }
    try {
        finish(round.round);
    } catch (error) {
        // Decided all the same: whoever comes next finishes it
        logger.error(error);
    }
    return true;
};

const removeQuietly = (file: string): void => {
    try {
        rmSync(file, { force: true });
    } catch {
        // Nobody asks for it any more
    }
};

/** For a server that starts: finishes what the one before it had decided, and takes away what it had not. */
export const tidySaves = (): void => {
    if (!existsSync(saveDirectory())) {
        return;
    }
    finishSaves();
    const waiting = new Set(unfinished().flatMap(round => round.names.map(name => besideIt(name, round))));
    readdirSync(saveDirectory())
        .filter(file => LEFT_BESIDE.test(file))
        .map(file => join(saveDirectory(), file))
        .filter(file => !waiting.has(file))
        .forEach(removeQuietly);
};
