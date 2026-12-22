import { writeSync } from 'fs';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

/**
 * Ends the process when the world has stopped for good, so that Docker's restart policy brings it back: a tick that never
 * returns, or code that never gives the thread up. The second leaves the main thread unable to do anything, so the watch
 * sits on a thread of its own. Once the tick has not moved for several looks in a row it asks the main thread to save the
 * players and exit; if that has not happened within `graceMs`, it kills the process, and the players keep their last
 * autosave.
 *
 * It starts looking at the first tick, so a slow start is never taken for a stop.
 */
export interface StallWatchOptions {
    /** How long between looks. */
    everyMs: number;
    /** How many looks in a row must find the tick where it was. */
    looks: number;
    /** How long the main thread has to save and exit, before it is killed. */
    graceMs: number;
}

/** A minute without a tick: a hundred of them, far beyond any slow one. */
export const STALL_WATCH: StallWatchOptions = { everyMs: 5000, looks: 12, graceMs: 10_000 };

/** How often, at the least, the main thread tells the watch its tick. */
const TELL_MS = 500;
/** The exit code of a world that was ended for having stopped, to tell it from a crash in the container's history. */
export const STALLED_EXIT_CODE = 70;

interface WatchData extends StallWatchOptions {
    shared: SharedArrayBuffer;
}

/**
 * Watches `tick` from another thread. `save` is called on the main thread, when it can still run, before the process ends.
 * Returns a function that ends the watch, for a shutdown that was asked for.
 */
export const watchForStall = (tick: () => number, save: () => void, options: StallWatchOptions = STALL_WATCH): (() => void) => {
    const shared = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
    const told = new Int32Array(shared);
    Atomics.store(told, 0, tick());
    const telling = setInterval(() => Atomics.store(told, 0, tick()), Math.min(TELL_MS, options.everyMs / 2));
    telling.unref();

    const watch = new Worker(__filename, { workerData: { ...options, shared } satisfies WatchData });
    watch.unref();
    watch.on('message', (stoppedAt: number) => {
        // It ticked again before this was read: the watch sees that too, and goes on looking
        if (tick() !== stoppedAt) {
            return;
        }
        try {
            save();
        } catch (error) {
            say(`the players could not all be saved: ${error instanceof Error ? error.stack : error}`);
        }
        process.exit(STALLED_EXIT_CODE);
    });
    watch.on('error', error => say(`the watch itself failed, and nothing watches the world now: ${error.stack ?? error}`));
    return () => {
        clearInterval(telling);
        void watch.terminate();
    };
};

/** Straight to the process's error output: a worker's console goes through the main thread, which may never run again. */
const say = (line: string): void => void writeSync(2, `${new Date().toISOString()} STALL WATCH: ${line}\n`);

const look = ({ everyMs, looks, graceMs, shared }: WatchData): void => {
    const told = new Int32Array(shared);
    let last = Atomics.load(told, 0);
    let ticking = false;
    let still = 0;
    let killing: NodeJS.Timeout | undefined;
    setInterval(() => {
        const tick = Atomics.load(told, 0);
        if (tick !== last) {
            if (killing) {
                clearTimeout(killing);
                killing = undefined;
                say(`the world ticks again, at tick ${tick}: left running.`);
            }
            last = tick;
            ticking = true;
            still = 0;
            return;
        }
        if (!ticking || killing) {
            return;
        }
        still++;
        if (still < looks) {
            return;
        }
        say(`the world has not ticked for ${(still * everyMs) / 1000} seconds, since tick ${tick}. Saving the players and restarting.`);
        parentPort!.postMessage(tick);
        killing = setTimeout(() => {
            say(`the main thread did not answer within ${graceMs / 1000} seconds: killed, unsaved. Players keep their last autosave.`);
            process.kill(process.pid, 'SIGKILL');
        }, graceMs);
    }, everyMs);
};

if (!isMainThread && workerData?.shared) {
    look(workerData as WatchData);
}
