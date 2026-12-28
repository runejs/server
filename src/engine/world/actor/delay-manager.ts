import { Actor } from '@engine/world/actor/actor';
import { turnClock } from '@engine/world/actor/tick-queue';

/**
 * Types of delays that can be applied to actors
 *
 * @see {@link https://osrs-docs.com/docs/mechanics/delays/#known-delays}
 */
export enum DelayType {
    /**
     * 1-tick delay applied when an entity moves to synchronize animations
     */
    ARRIVE = 'arrive',

    /**
     * Normal delay that prevents actions for a specified duration
     */
    NORMAL = 'normal',

    /**
     * A stun: no script's wait but a hold with an end, as Lost City 377's `%stunned`. What is clicked in the tick it ends is
     * taken, where a script's delay refuses it (the game takes input before it lifts a delay), and what is done without a step
     * a tick sooner ({@link DelayManager.holdsFeet}).
     */
    STUN = 'stun',
}

/**
 * Manages delay states and timing for an Actor.
 *
 * Delays prevent most actions and script execution:
 * - Blocks queue processing (except soft tasks)
 * - Blocks entity interactions
 * - Blocks most interface interactions
 * - Allows some predetermined movement to continue
 *
 * Delays count down at the start of the actor's tick, before the queue is processed. A delay of `n` applied
 * during tick N holds the actor through the `n` input windows that follow, and a script awaiting it resumes at
 * the start of tick N+n, before that tick's queue runs. That is the shape of `p_delay`: the delay pauses the
 * script that set it, and the script is resumed when the delay ends at the start of the tick.
 *
 * @see {@link https://osrs-docs.com/docs/mechanics/delays/} - OSRS Delay System
 */
export class DelayManager {
    /** Current script's delay type if any */
    private currentDelay: DelayType.ARRIVE | DelayType.NORMAL | null = null;

    /** Ticks remaining in current script's delay */
    private delayTicks: number = 0;

    /** Whether the arrive delay under way is still in its first tick: the engine's own wait after a step, before any script has begun */
    private isArriving = false;

    /** Ticks remaining in a stun, which runs beside a script's delay and ends by itself: neither lengthens the other */
    private stunTicks: number = 0;

    /** Tick when current delay started */
    private delayStartTick: number = 0;

    /** The world tick whose countdown this actor last took, for {@link scriptDelay} */
    private countedTick: number | null = null;

    /** Scripts waiting for the current delay to end */
    private waiters: { resolve: () => void; reject: (reason: string) => void }[] = [];

    constructor(private actor: Actor) {}

    /**
     * Apply an arrive delay to synchronize with movement: a tick, or as many as given. A delay already running is
     * left as it is.
     *
     * @returns A promise that resolves once the actor is free again, as {@link applyDelay} does.
     */
    public applyArriveDelay(ticks: number = 1): Promise<void> {
        // Only apply if no current delay
        if (!this.currentDelay && this.stunTicks === 0) {
            this.actor.wake();
            this.currentDelay = DelayType.ARRIVE;
            this.delayTicks = ticks;
            this.isArriving = true;
            this.delayStartTick = this.actor.tickQueue.currentTick;
        }

        return this.whenFree();
    }

    /**
     * Apply a normal delay for a specified duration.
     *
     * @param ticks Number of ticks to delay for
     * @returns A promise that resolves once the delay has ended, in the tick it ends, so a script can
     *          `await` its own delay and carry on the moment the actor is free. Resolves at once for a
     *          non-positive duration and rejects if the actor is destroyed first.
     */
    public applyDelay(ticks: number): Promise<void> {
        // A longer delay already running keeps its length; a shorter one never cuts it. A non-positive duration
        // clears the delay outright rather than leaving a type behind with no ticks, which would block every
        // later arrive delay.
        this.actor.wake();
        this.currentDelay = ticks > 0 ? DelayType.NORMAL : null;
        this.delayTicks = ticks > 0 ? Math.max(this.delayTicks, ticks) : 0;
        this.delayStartTick = this.actor.tickQueue.currentTick;

        if (this.getRemainingTicks() === 0) {
            this.release();
        }

        return this.whenFree();
    }

    /**
     * Stuns the actor for the given ticks: held as by a delay, but for a click of the tick it ends in ({@link DelayType.STUN}).
     * A longer stun already running keeps its length.
     *
     * @returns A promise that resolves once the actor is free again, as {@link applyDelay} does.
     */
    public applyStun(ticks: number): Promise<void> {
        this.actor.wake();
        this.stunTicks = Math.max(this.stunTicks, ticks);
        return this.whenFree();
    }

    /**
     * 2004Scape's `p_delay(n)`: holds the actor and resumes the script `n + 1` ticks after the tick it runs in, wherever
     * in the tick that is. A script in the actor's own turn runs after the turn's countdown, so that is
     * `applyDelay(n + 1)`. One run between ticks (a dialogue option or a button clicked) runs in the next tick, as
     * the game takes input at the start of its cycle, and one run before the actor's turn comes runs ahead of the
     * turn's countdown: both have a countdown still to come in their own tick, and are held one tick more for it.
     */
    public scriptDelay(n: number): Promise<void> {
        const counted = turnClock.inProgress && this.countedTick === turnClock.tick;
        return this.applyDelay(n + (counted ? 1 : 2));
    }

    /**
     * Resolves once the actor is free of delays: at once when not delayed, otherwise at the start of the tick
     * the current delay ends.
     */
    public whenFree(): Promise<void> {
        if (this.getRemainingTicks() === 0) {
            return Promise.resolve();
        }

        const free = new Promise<void>((resolve, reject) => {
            this.waiters.push({ resolve, reject });
        });
        // Many hold an actor without waiting for the hold to end (a death, a guard's catch): the rejection a world
        // shutting down sends is theirs to ignore, and must not surface as unhandled. A caller that awaits still
        // gets it
        free.catch(() => undefined);
        return free;
    }

    /**
     * Process delays on each game tick
     */
    public tick(): void {
        this.countedTick = turnClock.tick;
        if (this.getRemainingTicks() === 0) {
            return;
        }
        this.delayTicks = Math.max(0, this.delayTicks - 1);
        this.stunTicks = Math.max(0, this.stunTicks - 1);
        this.isArriving = false;
        if (this.delayTicks === 0) {
            this.currentDelay = null;
        }
        if (this.getRemainingTicks() === 0) {
            this.release();
        }
    }

    /**
     * Check if actor is currently delayed
     */
    public isDelayed(): boolean {
        return this.delayTicks > 0 || this.stunLeft() > 1;
    }

    /**
     * Whether a stun holds the actor's feet. It does a tick longer than it holds their hands ({@link isDelayed}): OSRS has the
     * first step on the eighth tick of a pickpocket's stun, by a click of that tick (70 of 78), and the next pocket, of someone
     * right beside, begun on the seventh and never sooner (77 of 174; cap1102 t17740, cap1757 t21730).
     */
    public holdsFeet(): boolean {
        return this.stunLeft() > 0;
    }

    /**
     * Whether a script holds the actor, so that nothing they carry or wear is to be clicked, used, dropped or dragged: Lost City 377's
     * `player.delayed` (OpHeldHandler.ts and its sisters). A stun is no script's hold, and neither is the tick between the last step and
     * what is walked up to, in which no script has begun yet.
     */
    public holdsHands(): boolean {
        return this.delayTicks > 0 && !(this.currentDelay === DelayType.ARRIVE && this.isArriving);
    }

    /** What is left of a stun in this tick; asked between ticks, by a click, in the coming one, which the click is played in. */
    private stunLeft(): number {
        return Math.max(0, this.stunTicks - (turnClock.inProgress ? 0 : 1));
    }

    /**
     * Get the type of current delay if any: a script's before a stun
     */
    public getDelayType(): DelayType | null {
        return this.currentDelay ?? (this.stunTicks > 0 ? DelayType.STUN : null);
    }

    /**
     * Get remaining ticks until the actor is free of the current delay and stun
     */
    public getRemainingTicks(): number {
        return Math.max(this.delayTicks, this.stunTicks);
    }

    /**
     * Ends every delay for good: scripts waiting on one are rejected so their cleanup runs.
     */
    public destroy(): void {
        this.currentDelay = null;
        this.delayTicks = 0;
        this.stunTicks = 0;
        const waiters = this.waiters;
        this.waiters = [];
        for (const waiter of waiters) {
            waiter.reject('Actor destroyed');
        }
    }

    /**
     * Lets every script waiting on the delay continue.
     */
    private release(): void {
        const waiters = this.waiters;
        this.waiters = [];
        for (const waiter of waiters) {
            waiter.resolve();
        }
    }
}
