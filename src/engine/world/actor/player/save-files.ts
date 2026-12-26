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
 * A file of the world's own that content keeps (a chest everybody gives to: ../../kept-files.ts) goes the same way with them, so that what goes from a player into
 * it, or out of it to one, is in one of the two and in one alone.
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
/** The folder of the world's own files: beside the saves every name is a player's. */
const WORLD = 'world';

/** One writing of saves together. */
interface Round {
    round: string;
    names: string[];
    /** The world's own files in it, by their names in its folder. A server of before them finishes the players' saves, and leaves these. */
    files?: string[];
    /**
     * What stood in each one's place as the round was written ({@link printOf}), by its key: only that may be replaced. By what is in it, and not by a time or a count: a
     * backup put back has a new time, and an older server counts nothing. One that could not be read is not in it, nor is any of a round of before this.
     */
    over?: Record<string, string>;
}
const NO_SAVE = 'none';
/** A player's save or a file of the world's: what a round calls it, and where it is. */
interface Kept {
    key: string;
    place: string;
}
const saveOfPlayer = (username: string): Kept => ({ key: username, place: saveFile(username) });
const fileOfWorld = (name: string): Kept => ({ key: `${WORLD}/${name}`, place: join(saveDirectory(), WORLD, name) });
const keptIn = ({ names, files = [] }: Round): Kept[] => [...names.map(saveOfPlayer), ...files.map(fileOfWorld)];

/** What tells one state of a file from another. */
const printOf = ({ place }: Kept): string => (existsSync(place) ? createHash('sha256').update(readFileSync(place)).digest('hex') : NO_SAVE);
/** Whether somebody has written it since the round was: another server, or a person. */
const writtenSince = (kept: Kept, { over }: Round): boolean => over?.[kept.key] !== undefined && over[kept.key] !== printOf(kept);
const besideIt = ({ place }: Kept, { round }: Round): string => `${place}.${round}.new`;
const LEFT_BESIDE = /\.json\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.new$/;
const DECIDING = 'saves-together.json';
const deciding = (): string => join(saveDirectory(), WORLD, DECIDING);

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

const beingWritten = (file: string): string => `${file}.new`;
const putInPlace = (file: string, content: string): void => {
    writeFileSync(beingWritten(file), content);
    renameSync(beingWritten(file), file);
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
        for (const kept of keptIn(round)) {
            const from = besideIt(kept, round);
            if (!existsSync(from)) {
                // In its place since the last try
                continue;
            }
            try {
                if (round.round !== justDecided && writtenSince(kept, round)) {
                    const aside = `${kept.place}.${round.round}.passed-over`;
                    renameSync(from, aside);
                    logger.error(
                        `${kept.key}'s save has been written since the one that was to replace it, which is put aside in ${aside}: an older server has run in between, or somebody has put a save back. Whatever they gave or got in the minute before that may be with both, or with neither.`,
                    );
                    continue;
                }
                renameSync(from, kept.place);
            } catch (error) {
                whole = false;
                logger.error(`${kept.key}'s save is decided, but cannot be put in its place: it stays in ${from}.`);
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

/** Where it is: in its place, or beside it still if that could not be had. */
const whereIs = (kept: Kept): string => {
    finishSaves();
    const waiting = unfinished().filter(round => keptIn(round).some(({ key }) => key === kept.key));
    const beside = waiting.findLast(round => existsSync(besideIt(kept, round)) && !writtenSince(kept, round));
    return beside ? besideIt(kept, beside) : kept.place;
};
const placeOf = (username: string): string => whereIs(saveOfPlayer(username.toLowerCase()));
const contentOf = (file: string): string | null => (existsSync(file) ? readFileSync(file, 'utf8') : null);

export const saveExists = (username: string): boolean => existsSync(placeOf(username));

/** A player's save as it is written, or null where there is none. */
export const readSave = (username: string): string | null => contentOf(placeOf(username));

/** A file of the world's that is written with the saves, or null where there is none. */
export const readFileOfWorld = (name: string): string | null => contentOf(whereIs(fileOfWorld(name)));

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

/** Writes these saves, by name, and these files of the world's, by theirs: all of them or none. */
export const writeTogether = (saves: ReadonlyMap<string, string>, files: ReadonlyMap<string, string> = new Map()): boolean => {
    const names = [...saves.keys()].map(username => username.toLowerCase());
    const round: Round = { round: randomUUID(), names, files: [...files.keys()], over: {} };
    const together = keptIn(round);
    const contents = [...saves.values(), ...files.values()];
    try {
        finishSaves();
        for (const kept of together) {
            try {
                round.over![kept.key] = printOf(kept);
            } catch (error) {
                logger.error(`${kept.place} cannot be read, and will be replaced by whatever it is then.`);
                logger.error(error);
            }
        }
        mkdirSync(dirname(deciding()), { recursive: true });
        together.forEach((kept, at) => writeFileSync(besideIt(kept, round), contents[at]));
        // Of an older round only those count still that are not in this one
        const older = unfinished().map(each => ({
            ...each,
            names: each.names.filter(name => !names.includes(name)),
            files: each.files?.filter(name => !files.has(name)),
        }));
        putInPlace(deciding(), JSON.stringify([...older.filter(each => keptIn(each).length), round], null, 4));
    } catch (error) {
        logger.error(`${together.length} saves could not be written together: the ones before them stay.`);
        logger.error(error);
        together.forEach(kept => removeQuietly(besideIt(kept, round)));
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
    // A round it was still deciding
    removeQuietly(beingWritten(deciding()));
    const waiting = new Set(unfinished().flatMap(round => keptIn(round).map(kept => besideIt(kept, round))));
    for (const folder of [saveDirectory(), join(saveDirectory(), WORLD)].filter(existsSync)) {
        readdirSync(folder)
            .filter(file => LEFT_BESIDE.test(file))
            .map(file => join(folder, file))
            .filter(file => !waiting.has(file))
            .forEach(removeQuietly);
    }
};
