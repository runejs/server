import { logger } from '@runejs/common';

/** How long a repeated error is only counted, in ticks: a minute. */
const QUIET_TICKS = 100;
/** How many of those it happened to are named when the count is written. */
const NAMED = 5;

interface Repeats {
    loggedAt: number;
    count: number;
    names: Set<string>;
    last: string;
}

const describe = (error: unknown): string => (error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error));

/** Where an error was thrown: its kind and the innermost line of its stack. Its words may differ each time. */
const placeOf = (error: unknown): string => {
    if (!(error instanceof Error)) {
        return String(error);
    }
    const frame = (error.stack ?? '').split('\n').find(line => /^\s+at /.test(line));
    return `${error.name} ${frame?.trim() ?? error.message}`;
};

/**
 * Writes down what goes wrong in the world's tick: the first time in full, with its stack and whose turn it was; after
 * that, for a minute at a time, only how often and to whom, so an actor that fails every tick, or a fault that every NPC
 * has, cannot fill the disk. The same place in the code is the same error, whoever it happens to.
 */
export class TickErrors {
    private readonly known = new Map<string, Repeats>();

    public constructor(private readonly write: (line: string) => void = line => logger.error(line)) {}

    public report(who: string, error: unknown, tick: number): void {
        const place = placeOf(error);
        const repeats = this.known.get(place);
        if (repeats) {
            repeats.count++;
            repeats.last = who;
            if (repeats.names.size < NAMED) {
                repeats.names.add(who);
            }
            return;
        }
        this.known.set(place, { loggedAt: tick, count: 0, names: new Set(), last: who });
        this.write(`Tick ${tick}, ${who} failed: ${describe(error)}`);
    }

    /** As a tick ends: an error that was only counted for a minute is written as its count, and forgotten once it stops. */
    public tickDone(tick: number): void {
        for (const [place, repeats] of this.known) {
            if (tick - repeats.loggedAt < QUIET_TICKS) {
                continue;
            }
            if (repeats.count === 0) {
                this.known.delete(place);
                continue;
            }
            this.write(
                `Tick ${tick}, ${repeats.count} more times since tick ${repeats.loggedAt}: ${place}; ` +
                    `${[...repeats.names].join('; ')}${repeats.count > repeats.names.size ? `; last ${repeats.last}` : ''}`,
            );
            repeats.loggedAt = tick;
            repeats.count = 0;
            repeats.names.clear();
        }
    }
}
