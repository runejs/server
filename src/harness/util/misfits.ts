import { ByteBuffer } from '@runejs/common';
import { whoCalled } from './who-called';

/**
 * Whether what the server writes fits the number it is written as. Anything beyond goes out as 0, as a line of the log, or has its upper bits cut off
 * without even that: and a shot, a level or a place that is wrong on the screen fails no scene that asks the server alone.
 *
 * It sees every byte, short, 24, 32 and 64 bit number and every run of bits, from Scene.create on, whichever packet they are for: the login's, the
 * map's, the updates of players and monsters, and words, which are bytes there. What it does NOT see:
 * - a number that fits and means something else: 200 where the client reads a byte with a sign;
 * - one the sender has cut to size itself (`plays & 7`), and a fraction, which is written without what is behind the point;
 * - what is written past the buffer's own methods: the update server's cache files, a block of bytes made elsewhere;
 * - what is written before the scene is made, or by a server that is not in this process;
 * - and all that no scene plays.
 */
const BOUNDS: Partial<Record<string, readonly [least: number, most: number]>> = {
    byte: [-128, 255],
    short: [-32768, 65535],
    int24: [-8388608, 16777215],
    int: [-2147483648, 4294967295],
};
/** How far off somebody stands who comes into view: the only numbers of so many bits, and the only bits that can be below nothing. */
const OFFSET_BITS = 5;

const within = (value: number, [least, most]: readonly [number, number]): boolean => value >= least && value <= most;

/** Whether the buffer can write the value as a number of that kind; words are no number, and the two sorts of `smart` are asked as what they become. */
export const fits = (value: unknown, kind: string): boolean => {
    if (kind.toLowerCase() === 'long') {
        return typeof value === 'bigint';
    }
    const bounds = BOUNDS[kind.toLowerCase()];
    // Yes and no are written as 1 and 0
    return !bounds || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && within(value, bounds));
};

/** Whether the value goes into so many bits with nothing cut off. */
export const fitsBits = (value: unknown, bits: number): boolean => {
    const half = 2 ** (bits - 1);
    return typeof value === 'number' && within(value, bits === OFFSET_BITS ? [-half, half - 1] : [0, 2 * half - 1]);
};

/** Each place that wrote what does not fit, by what it wrote there: the first such thing, and how many there were. */
const faults = new Map<string, { first: string; times: number }>();
const note = (first: string, kind: string): void => {
    const where = `${kind} by ${whoCalled()}`;
    const known = faults.get(where);
    faults.set(where, { first: known?.first ?? first, times: (known?.times ?? 0) + 1 });
};

type Put = (this: ByteBuffer, value: unknown, kind?: string, ...more: unknown[]) => unknown;
let watched = false;

/** From now on every number written is held against the kind it is written as, and against the room there is. */
export const watchMisfits = (): void => {
    faults.clear();
    if (watched) {
        return;
    }
    watched = true;
    const buffer = ByteBuffer.prototype;
    const { putBits, putBytes } = buffer;
    const put = buffer.put as Put;

    const watching: Put = function (value, kind = 'byte', ...more) {
        const fit = fits(value, kind);
        if (!fit) {
            note(String(value), `a ${kind.toLowerCase()}`);
        }
        const written = put.call(this, value, kind, ...more);
        // Refused though it fits: there is no room left
        if (fit && written === null) {
            note(`${this.writerIndex} bytes`, `more than a packet of ${this.length}`);
        }
        return written;
    };
    buffer.put = watching as typeof buffer.put;

    buffer.putBits = function (bits, value) {
        if (!fitsBits(value, bits)) {
            note(String(value), `${bits} bits`);
        }
        const written = putBits.call(this, bits, value);
        if (this.bitIndex > this.length * 8) {
            note(`${this.bitIndex} bits`, `more than a packet of ${this.length}`);
        }
        return written;
    };

    buffer.putBytes = function (from, start, end) {
        const written = putBytes.call(this, from, start, end);
        if (this.writerIndex > this.length) {
            note(`${this.writerIndex} bytes`, `more than a packet of ${this.length}`);
        }
        return written;
    };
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
