import { logger } from '@runejs/common';

export type TickFunction = () => Promise<void>;

/**
 * Decides *when* the world ticks. The world itself only knows how to run one tick.
 *
 * Production uses `IntervalTickDriver`, which re-arms a timer after every tick. A test harness uses
 * `ManualTickDriver` and advances the clock by hand, so nothing in gameplay ever waits on wall-clock time.
 */
export interface TickDriver {
    start(tick: TickFunction): void;
    stop(): void;
}

export type TickTimingListener = (durationMs: number, delayMs: number) => void;

/**
 * Ticks on a timer, subtracting each tick's own processing time from the pause before the next one.
 */
export class IntervalTickDriver implements TickDriver {
    private tick: TickFunction | null = null;
    private timer: NodeJS.Timeout | null = null;

    public constructor(
        private readonly tickLengthMs: number,
        private readonly onTickTimed?: TickTimingListener,
        private readonly onTickFailed: (error: unknown) => void = error =>
            logger.error(`A tick failed: ${error instanceof Error ? error.stack : error}`),
    ) {}

    public start(tick: TickFunction): void {
        this.tick = tick;
        this.arm(this.tickLengthMs);
    }

    public stop(): void {
        this.tick = null;
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private arm(delayMs: number): void {
        this.timer = setTimeout(() => this.run(), delayMs);
    }

    private async run(): Promise<void> {
        const tick = this.tick;
        if (!tick) {
            return;
        }

        const start = Date.now();
        try {
            await tick();
        } catch (error) {
            // The next tick comes whatever went wrong in this one: without it the world would stand still for everyone
            this.onTickFailed(error);
        }
        const duration = Date.now() - start;
        const delay = Math.max(this.tickLengthMs - duration, 0);

        this.onTickTimed?.(duration, delay);

        if (this.tick) {
            this.arm(delay);
        }
    }
}

/**
 * Ticks only when told to. `advance(n)` runs exactly `n` ticks back to back and, after each one, lets the
 * event loop turn once so that anything a tick scheduled through promises or sockets has settled before
 * the next tick begins.
 */
export class ManualTickDriver implements TickDriver {
    private tick: TickFunction | null = null;

    public start(tick: TickFunction): void {
        this.tick = tick;
    }

    public stop(): void {
        this.tick = null;
    }

    public get started(): boolean {
        return this.tick !== null;
    }

    public async advance(ticks: number = 1): Promise<void> {
        for (let i = 0; i < ticks; i++) {
            const tick = this.tick;
            if (!tick) {
                throw new Error('The manual tick driver has not been started.');
            }

            await tick();
            await new Promise<void>(resolve => setImmediate(resolve));
        }
    }
}
