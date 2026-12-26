import { Actor } from '@engine/world/actor/actor';
import { INTERRUPTION_REASONS } from '@engine/world/actor/interruption';
import { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import type { Subscription } from 'rxjs';

/**
 * Represents different queue types for tick tasks.
 *
 * @see {@link https://osrs-docs.com/docs/mechanics/queues/#queue-types}
 */
export enum QueueType {
    /**
     * Weak tasks are removed by any interruption (movement, combat, interfaces, etc)
     * and are cleared if any Strong tasks exist in the queue
     */
    WEAK = 'weak',

    /**
     * A turn of a batch, several made at one choosing, or of gathering: weak, but a level gained does not end it. It waits while the level's
     * box stands, and the box of what the level opens after it, and for the box of a second level, with its time running on, so that it is
     * taken as soon as they are read. A step or another click ends it as it ends all weak work.
     *
     * UNVERIFIED (CW-124): that it waits under the box, Lost City 377's cooking alone; two films (Pa_BfSX1qmI, 4 November 2006; WJ2gW6dx_vo,
     * 10 April 2007) show that a batch outlives the level, and would fit a batch that goes on underneath too. The picture of the first of
     * them, from 1:34 to 1:46, would settle it; for gathering, which no film shows, that of ghfKpXe7N5s (3 July 2007) from 2:59 to 3:15.
     */
    BATCH = 'batch',

    /**
     * Normal tasks are processed normally but skipped if a modal interface is open
     */
    NORMAL = 'normal',

    /**
     * Strong tasks remove all Weak tasks from the queue and force close modal interfaces
     */
    STRONG = 'strong',

    /**
     * Soft tasks cannot be interrupted and always execute when their time comes,
     * even during delays. Also forces modal interfaces closed.
     */
    SOFT = 'soft',

    /**
     * Background tasks execute when their time comes whatever is open and whatever holds the actor, and close nothing: a
     * player's regeneration, their prayer's drain (player/timer.ts)
     */
    BACKGROUND = 'background',
}

/**
 * Configuration options for requesting a tick task
 */
export interface RequestTickOptions {
    /**
     * Number of game ticks to wait before executing
     */
    ticks: number;

    /**
     * The type of task - determines how it behaves regarding interruptions
     * @default QueueType.NORMAL
     */
    type?: QueueType;

    /**
     * Work that may wait while nobody is near to see it (an NPC's wandering, its search for someone to attack): an NPC
     * whose queue holds nothing else may skip its turn (Npc.mayPause). A function is asked each time: work that may
     * wait only while something holds (a regeneration timer, while there is nothing to restore).
     */
    pausable?: boolean | (() => boolean);

    /**
     * Whether the task has become void meanwhile, asked as it comes due: it still ends, and shuts nothing. A blow that its target has
     * left behind by a teleport is not to shut what they have opened where they arrived.
     */
    isVoid?: () => boolean;
}

/**
 * Represents a queued tick task
 */
export interface TickTask {
    /** Number of ticks to wait */
    ticks: number;
    /** Promise that resolves when task completes */
    promise: Promise<void>;
    /** Function to resolve the promise */
    resolve: () => void;
    /** Function to reject the promise */
    reject: (reason?: any) => void;
    /** Type of task */
    type: QueueType;
    /** Tick number when task was started */
    startTick: number;

    /** Set once the task's promise has been rejected, so it can be dropped from the queue */
    rejected?: boolean;

    /** Work that may wait while nobody is near (RequestTickOptions.pausable) */
    pausable?: boolean | (() => boolean);

    /** Whether it has become void meanwhile (RequestTickOptions.isVoid) */
    isVoid?: () => boolean;
}

/**
 * Manages tick-based timing and scheduling for an Actor.
 *
 * Implements OSRS-style task queuing with different task types:
 * - WEAK tasks are removed by interruptions or presence of STRONG tasks
 * - BATCH tasks are weak ones that a level gained does not end: they wait until its box is read
 * - NORMAL tasks are processed normally but skip if modal interface is open
 * - STRONG tasks clear WEAK tasks and force close modal interfaces
 * - SOFT tasks cannot be interrupted and always execute
 * - BACKGROUND tasks always execute as well, and leave modal interfaces open
 *
 * Tasks are processed in order and can be delayed by game ticks. Delayed actors
 * cannot process most tasks except for SOFT tasks.
 *
 * Each tick represents 600ms in the game world.
 *
 * @see {@link https://osrs-docs.com/docs/mechanics/queues/} - OSRS Queue Documentation
 * @see {@link https://osrs-docs.com/docs/mechanics/delays/} - OSRS Delay System
 */

/**
 * The world's turn order as the queues need it: which world tick is being played, and whether actors are taking
 * their turns in it right now. The world sets it; nothing else should.
 */
export const turnClock = { tick: 0, inProgress: false };

export class TickQueue {
    /** Current game tick counter */
    public currentTick: number = 0;
    /** The world tick in which this queue last took its turn */
    private lastTurn: number | null = null;
    /** List of queued tasks */
    private tasks: TickTask[] = [];
    private readonly interruptions: Subscription;
    /**
     * Creates a new TickQueue for the given actor
     * @param actor The actor this queue belongs to
     */
    constructor(private actor: Actor) {
        // Anything the actor does on their own initiative clears their weak tasks. Movement scripted for
        // them, such as walking to the object an action is about to use, does not.
        this.interruptions = this.actor.interrupted$.subscribe(reason => {
            const isOfALevel = reason === 'interface' && isPlayer(this.actor) && this.actor.interfaceState.tellsOfALevel;
            this.clearWeakTasks(INTERRUPTION_REASONS[reason], isOfALevel ? [QueueType.WEAK] : undefined);
        });
    }

    /**
     * Removes all WEAK tasks from the queue, and those of a batch
     * @param reason The reason for clearing tasks, passed to reject()
     */
    private clearWeakTasks(reason: string, types: QueueType[] = [QueueType.WEAK, QueueType.BATCH]): void {
        this.tasks = this.tasks.filter(task => {
            if (types.includes(task.type)) {
                task.reject(reason);
                return false;
            }
            return true;
        });
    }

    /**
     * Request to wait for a specific number of ticks
     *
     * Tasks are queued based on their type:
     * - WEAK tasks can be interrupted by movement/actions
     * - NORMAL tasks skip if modal interface is open
     * - STRONG tasks clear WEAK tasks and close modals
     * - SOFT tasks cannot be interrupted
     *
     * @param options Configuration options for the tick request
     * @returns Promise that resolves when the ticks have elapsed or rejects if interrupted
     * @throws Error if trying to add a task while a blocking task exists
     *
     * @example
     * ```typescript
     * // Wait 3 ticks with WEAK type (interruptible)
     * try {
     *   await actor.tickQueue.requestTicks({
     *     ticks: 3,
     *     type: QueueType.WEAK
     *   });
     *   // Action after 3 ticks if not interrupted
     * } catch (error) {
     *   // Handle interruption
     * }
     * ```
     */
    public async requestTicks(options: RequestTickOptions): Promise<void> {
        const { ticks, type = QueueType.NORMAL, pausable = false, isVoid } = options;

        // Handle STRONG tasks entering queue
        if (type === QueueType.STRONG) {
            // Clear weak tasks first
            this.clearWeakTasks('Strong task present');

            // Force close modal interfaces
            if (isPlayer(this.actor)) {
                this.actor.interfaceState.closeAllSlots();
            }
        }

        // Handle SOFT tasks entering queue
        if (type === QueueType.SOFT && isPlayer(this.actor)) {
            // Force close modal interfaces immediately
            this.actor.interfaceState.closeAllSlots();
        }

        let resolveFunc: () => void;
        let rejectFunc: (reason?: any) => void;

        const promise = new Promise<void>((resolve, reject) => {
            resolveFunc = resolve;
            rejectFunc = reject;
        });

        const task: TickTask = {
            ticks,
            promise,
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            resolve: resolveFunc!,
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            reject: rejectFunc!,
            type,
            startTick: this.startTickForRequest(),
            pausable,
            isVoid,
        };

        this.tasks.push(task);
        if (pausable !== true) {
            this.actor.wake();
        }
        return promise;
    }

    /**
     * Processes queued tasks on each game tick.
     *
     * Processing rules:
     * - Skips if actor is delayed (except SOFT tasks)
     * - NORMAL tasks skip if modal interface open
     * - STRONG/SOFT tasks force close modal interfaces
     * - Continues processing until no tasks were processed in a loop
     */
    public tick(): void {
        this.currentTick++;
        this.lastTurn = turnClock.tick;

        // A strong task present at the start of the tick clears any queued weak tasks
        if (this.hasStrongTask()) {
            this.clearWeakTasks('Strong task present');
        }

        let processedTasks = 0;
        do {
            processedTasks = 0;

            // Tasks are processed in insertion order
            for (let i = 0; i < this.tasks.length; i++) {
                const task = this.tasks[i];

                // Re-read the delay each iteration; a resolved task may have delayed the actor
                const isDelayed = this.actor.delayManager.isDelayed();

                // Only process task if:
                // 1. It's a SOFT or a BACKGROUND task (these ignore delays)
                // 2. OR actor is not delayed and task can be processed
                const ignoresDelays = task.type === QueueType.SOFT || task.type === QueueType.BACKGROUND;
                if (ignoresDelays || (!isDelayed && this.canProcessTask(task))) {
                    if (this.shouldCompleteTask(task)) {
                        // Handle modal interfaces for STRONG/SOFT tasks
                        const closes = task.type === QueueType.STRONG || task.type === QueueType.SOFT;
                        if (closes && isPlayer(this.actor) && !task.isVoid?.()) {
                            this.actor.interfaceState.closeAllSlots();
                        }

                        task.resolve();
                        this.tasks.splice(i, 1);
                        i--;
                        processedTasks++;
                    }
                } else if (task.rejected) {
                    // canProcessTask rejected the task; drop it so it is not retried every tick
                    this.tasks.splice(i, 1);
                    i--;
                }
            }
        } while (processedTasks > 0 && this.tasks.length > 0);
    }

    /** Whether everything queued may wait while nobody is near (RequestTickOptions.pausable), or nothing is. */
    public get onlyPausable(): boolean {
        return this.tasks.every(task => task.rejected || (typeof task.pausable === 'function' ? task.pausable() : task.pausable));
    }

    /** Whether the queue has been played in the tick whose turns are being taken. */
    public get hadTurn(): boolean {
        return this.lastTurn === turnClock.tick;
    }

    /**
     * Where a request starts counting: from the tick the script that makes it is played in, so a wait of N ends N
     * ticks after that tick, as the game's queue delays do. Only a request made in this actor's own turn, or after
     * it in the same tick, is played in a tick the queue's counter has already counted. Any other is played in a
     * tick whose turn is still to come, and starts one on from the counter:
     * - one actor's request on another during the world's turns, before that other's turn (an NPC hitting a player,
     *   since NPCs go first);
     * - input between ticks (a Make, Smelt or Make-X link clicked on a screen, an amount typed, an item used on an
     *   item), which the game takes at the start of its cycle and plays in the coming tick: a script it starts has
     *   its first wait counted from that tick. Recorded, from the tick the choice is played in (its animation):
     *   leather's piece two ticks on (stats/cap1862 t4863→4865), the pottery wheel's (stats/cap1757 t8428→8430),
     *   Fletching's cut (dialogue/cap1140 t16799→16801), a gem cut one tick on (r227/cap1875 t18→19).
     * DelayManager.scriptDelay makes the same count for a p_delay.
     *
     * An NPC's own loops (its wandering, its search for a target, its recovery) start as it is put in the world, from no
     * input at all: its first turn is the first of the wait, as Lost City's NPC timers count (`++timerClock >=
     * timerInterval` from the first turn on).
     */
    private startTickForRequest(): number {
        const turnCounted = turnClock.inProgress ? this.hadTurn : this.lastTurn === null && !isPlayer(this.actor);
        return turnCounted ? this.currentTick : this.currentTick + 1;
    }

    private shouldCompleteTask(task: TickTask): boolean {
        return this.currentTick - task.startTick >= task.ticks;
    }

    /**
     * Checks if a task can be processed based on its type and current conditions
     * @param task The task to check
     * @returns True if task can be processed, false otherwise
     */

    private canProcessTask(task: TickTask): boolean {
        // Check if task should execute in future
        if (this.currentTick < task.startTick + task.ticks) {
            return false;
        }

        // For players, handle modal interfaces
        if (isPlayer(this.actor)) {
            // NORMAL tasks skip if modal interface is open
            if (task.type === QueueType.NORMAL && this.actor.interfaceState.hasModalOpen()) {
                return false;
            }

            if (task.type === QueueType.BATCH && this.actor.hearsOfALevel) {
                return false;
            }

            // STRONG/SOFT tasks force close interfaces before processing
            if (task.type === QueueType.STRONG || task.type === QueueType.SOFT) {
                this.actor.interfaceState.closeAllSlots();
            }
        }

        // Weak tasks interrupted by strong tasks
        if ((task.type === QueueType.WEAK || task.type === QueueType.BATCH) && this.hasStrongTask()) {
            task.reject('Strong task present');
            task.rejected = true;
            return false;
        }

        return true;
    }

    /**
     * Checks if queue contains any strong tasks
     */
    private hasStrongTask(): boolean {
        return this.tasks.some(task => task.type === QueueType.STRONG);
    }

    /**
     * Cleans up the tick queue when the actor is destroyed.
     * Rejects all pending tasks.
     */
    public destroy(): void {
        this.interruptions.unsubscribe();
        this.rejectAllTasks('Actor destroyed');
    }

    /**
     * Rejects all tasks in the queue
     * @param reason The reason for rejection
     */
    private rejectAllTasks(reason: string = 'Tasks cancelled'): void {
        while (this.tasks.length > 0) {
            const task = this.tasks.pop();
            if (task) {
                task.reject(reason);
            }
        }
    }
}
