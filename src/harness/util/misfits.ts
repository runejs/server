import { ByteBuffer } from '@runejs/common';
import { whoCalled } from './who-called';

/**
 * Whether what the server writes fits the number it is written as. The buffer takes a byte of -128 to 255 and a short of -32768 to 65535: anything
 * beyond is a line of the log and a 0 to the client, and a shot, a level or a sound that is wrong on the screen fails no scene that asks the
 * server alone.
 */
const BOUNDS: Partial<Record<string, readonly [least: number, most: number]>> = { byte: [-128, 255], short: [-32768, 65535] };

/** Whether the buffer can write the value as a number of that kind; the kinds that have no bounds here are not asked about. */
export const fits = (value: unknown, kind: string): boolean => {
    const bounds = BOUNDS[kind.toLowerCase()];
    return !bounds || typeof value !== 'number' || !(value < bounds[0] || value > bounds[1]);
};

/** Each place that wrote what does not fit: the first such number, and how many there were. */
const faults = new Map<string, { first: number; times: number }>();

type Put = (this: ByteBuffer, value: unknown, kind?: string, ...more: unknown[]) => unknown;
let watched = false;

/** From now on every number written is held against the kind it is written as. */
export const watchMisfits = (): void => {
    faults.clear();
    if (watched) {
        return;
    }
    watched = true;
    const put = ByteBuffer.prototype.put as Put;
    const watching: Put = function (value, kind = 'byte', ...more) {
        if (!fits(value, kind)) {
            const where = `a ${kind.toLowerCase()} by ${whoCalled()}`;
            const known = faults.get(where);
            faults.set(where, { first: known?.first ?? (value as number), times: (known?.times ?? 0) + 1 });
        }
        return put.call(this, value, kind, ...more);
    };
    ByteBuffer.prototype.put = watching as typeof ByteBuffer.prototype.put;
};

/** What did not fit, a line for each place that wrote it. */
export const misfits = (): string[] => [...faults].map(([where, { first, times }]) => `${first} as ${where}, ${times} times`);

/** A scene fails for them, unless this is set to `line`: then they are but a line of its log. */
const HOW_LOUD = 'RUNEJS_MISFITS';

/** At a scene's end: what did not fit on one line of its log, "MISFIT: ...", to be looked for over all scenes, and a red scene. */
export const tellMisfits = (): void => {
    if (!faults.size) {
        return;
    }
    process.stdout.write(`MISFIT: ${misfits().join('; ')}\n`);
    if (process.env[HOW_LOUD] !== 'line') {
        throw new Error(`The server wrote numbers that do not fit, and the client was sent 0 for each:\n${misfits().join('\n')}`);
    }
};
