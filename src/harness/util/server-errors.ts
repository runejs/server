import { logger } from '@runejs/common';
import { whoCalled } from './who-called';

/**
 * What the server writes into its log as an error while a scene plays. It goes on after nearly all of them, and so did the scene: a plugin's fault that left every new
 * player without a pack on the screen (26 December 2026), a man on a pier who said nothing, for his lines named nobody who was there.
 *
 * It sees every `logger.error` from Scene.create on. What it does NOT see: what is written before that or by another process, what is swallowed without a word, and
 * promises that fail with nobody waiting.
 */
interface Fault {
    first: string;
    times: number;
}
const faults = new Map<string, Fault>();
let expected: RegExp[] = [];
/** The line to a client that broke: the client's doing, or the scene's as it ends, and never the server's. */
const NO_FAULT = [/^Socket destroyed due to error/];
let watched = false;

const LONGEST = 300;
const said = (words: unknown[]): string =>
    words
        .map(word => (word instanceof Error ? `${word.name}: ${word.message}` : String(word)))
        .join(' ')
        // On one line, as it is looked for
        .replace(/\s+/g, ' ')
        .slice(0, LONGEST);

export const watchServerErrors = (): void => {
    faults.clear();
    expected = [];
    if (watched) {
        return;
    }
    watched = true;
    const write = logger.error;
    logger.error = function (this: typeof logger, ...words: unknown[]) {
        const line = said(words);
        if (![...NO_FAULT, ...expected].some(pattern => pattern.test(line))) {
            // The same fault again, whatever numbers are in it
            const kind = line.replace(/\d+/g, '#');
            const known = faults.get(kind);
            faults.set(kind, { first: known?.first ?? `${line} (${whoCalled()})`, times: (known?.times ?? 0) + 1 });
        }
        return write.apply(this, words as Parameters<typeof write>);
    } as typeof logger.error;
};

/** For a scene that has the server fail on purpose: until its end, errors that read so are what it wants. */
export const expectServerError = (...patterns: RegExp[]): void => void expected.push(...patterns);

export const serverErrors = (): string[] =>
    [...faults.values()].map(({ first, times }) => (times === 1 ? first : `${first}, ${times} times`));

/** A scene fails for them, unless this is set to `line`: then they are but a line of its log. */
const HOW_LOUD = 'RUNEJS_SERVER_ERRORS';

/** At a scene's end: the errors on one line of its log, "SERVER ERROR: ...", to be looked for over all scenes, and a red scene. */
export const tellServerErrors = (): void => {
    if (!faults.size) {
        return;
    }
    process.stdout.write(`SERVER ERROR: ${serverErrors().join(' | ')}\n`);
    if (process.env[HOW_LOUD] !== 'line') {
        throw new Error(`The server wrote errors into its log while the scene played:\n${serverErrors().join('\n')}`);
    }
};
