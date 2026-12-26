import { readFileOfWorld } from '@engine/world/actor/player/save-files';
import { logger } from '@runejs/common';

/**
 * Files of the world's own that are written in the very round everybody's saves are, by the one write that decides them all (actor/player/save-files.ts): what players
 * put into something of the world's and take out of it, a chest they all give to, is then with the one or with the other, wherever the server stops. Content
 * moves things in memory, and needs neither a number for each nor a save of its own.
 *
 * Content is to ask {@link isKept} before it takes or gives: not while its file could not be read, nor after it could not be written. What went over in the minute
 * before that may be with both, or with neither, as with a player whose save cannot be made; what would go over later is not to.
 */
export interface KeptFile {
    /** Takes what the file has, or null where there is none yet. Throws when it can make nothing of it: then the file is left as it is, and never written. */
    read: (content: string | null) => void;
    write: () => string;
}

interface Keeping extends KeptFile {
    /** What the file has, as far as we know; undefined before it was read. */
    has?: string | null;
    kept: boolean;
}

/** Those of the world that runs. */
const files = new Map<string, Keeping>();

const NAMED = /^[a-z0-9-]+\.json$/;

/**
 * Has a file in the world's folder of the saves kept with them, and reads it at once, after whatever the server before this one had decided: `read` may ask the
 * players' saves too. A second under the same name takes the first one's place. It is for the world that runs now: another one begun in the same process, as tests
 * do, is to be asked anew, so this is called as the thing is first used, or by a hook, and not as a plugin's file is loaded.
 */
export const keepWithSaves = (name: string, { read, write }: KeptFile): void => {
    if (!NAMED.test(name)) {
        throw new Error(`A file kept with the saves is named in small letters, and .json: not ${name}.`);
    }
    const file: Keeping = { read, write, kept: false };
    files.set(name, file);
    try {
        const content = readFileOfWorld(name);
        read(content);
        file.has = content;
        file.kept = true;
    } catch (error) {
        logger.error(`${name} OF THE WORLD'S CANNOT BE READ: it is left as it is, and not written before the server starts again.`);
        logger.error(error);
    }
};

/** For a world that starts: what another one kept is not its. */
export const forgetKeptFiles = (): void => files.clear();

/** Whether the file was read, and is as it was last written: only then may anything go into what it keeps, or out of it. */
export const isKept = (name: string): boolean => files.get(name)?.kept === true;

/** What is to go into the round that is written now: those that have changed since the last. One that cannot be made is left out. */
export const filesToWrite = (): Map<string, string> => {
    const changed = new Map<string, string>();
    for (const [name, file] of files) {
        if (file.has === undefined) {
            continue;
        }
        try {
            const content = file.write();
            if (content === file.has) {
                file.kept = true;
            } else {
                changed.set(name, content);
            }
        } catch (error) {
            file.kept = false;
            logger.error(
                `${name} OF THE WORLD'S CANNOT BE WRITTEN: it stays as it was, and what players put in or took out since the last time is not in it.`,
            );
            logger.error(error);
        }
    }
    return changed;
};

/** Whether the round with these in it was written. */
export const filesWere = (changed: ReadonlyMap<string, string>, written: boolean): void => {
    for (const [name, content] of changed) {
        const file = files.get(name);
        if (file) {
            file.kept = written;
            file.has = written ? content : file.has;
        }
    }
};
