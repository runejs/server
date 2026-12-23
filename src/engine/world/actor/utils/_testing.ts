import type { Actor, ActorType } from '@engine/world/actor/actor';
import { DelayManager } from '@engine/world/actor/delay-manager';
import type { Interruption } from '@engine/world/actor/interruption';
import { TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { Subject } from 'rxjs';

/**
 * Builds a minimal fake Actor for testing the actor sub-systems that do not need a world.
 *
 * `TickQueue` and `DelayManager` only reach for a handful of members, so the whole actor graph
 * (which eagerly constructs the walking queue, skills, pathfinding and the active world) can be
 * avoided entirely.
 *
 * @param type Whether the actor should satisfy the `isPlayer` guard. NPC actors are built without
 *             an `interfaceState`, so any unguarded access to it fails the test loudly.
 */
export function createMockActor(type: ActorType = 'player') {
    const movementEvent = new Subject<void>();
    const interrupted = new Subject<Interruption>();
    const isDelayedMock = jest.fn().mockReturnValue(false);
    const closeAllSlotsMock = jest.fn();
    const hasModalOpenMock = jest.fn().mockReturnValue(false);
    const wakeMock = jest.fn();
    const leaveListeners = new Set<() => void>();

    const actor = {
        type,
        size: 1,
        walkingQueue: { movementEvent, clear: () => undefined, resetDirections: () => undefined, stepOnto: jest.fn(() => true) },
        interrupted$: interrupted.asObservable(),
        interrupt: (reason: Interruption) => interrupted.next(reason),
        delayManager: { isDelayed: isDelayedMock },
        tickQueue: { currentTick: 0 },
        wake: wakeMock,
        hasLeft: false,
        onLeave: (listener: () => void) => {
            leaveListeners.add(listener);
            return () => leaveListeners.delete(listener);
        },
        interfaceState:
            type === 'player'
                ? {
                      closeAllSlots: closeAllSlotsMock,
                      hasModalOpen: hasModalOpenMock,
                  }
                : undefined,
    } as unknown as Actor;

    /** The actor leaves the world. */
    const leave = (): void => {
        Object.assign(actor, { hasLeft: true });
        leaveListeners.forEach(listener => listener());
    };

    return { actor, leave, leaveListeners, movementEvent, interrupted, isDelayedMock, closeAllSlotsMock, hasModalOpenMock, wakeMock };
}

/**
 * Lets any pending promise callbacks run.
 *
 * `TickQueue.requestTicks` is declared `async`, so the promise handed to the caller settles a
 * couple of microtasks after the task resolves inside the synchronous tick loop.
 */
export function flushPromises(): Promise<void> {
    return new Promise(resolve => setImmediate(resolve));
}

/**
 * Plays one world tick as World.worldTick does: the turn clock opens, each actor takes its turn in order, what their
 * turns started settles while the turns are still in progress, and the clock closes. A request made from a script
 * continuing in a turn then counts as the world counts it, and one made outside (a test's own call, as input between
 * ticks) counts from the coming tick (TickQueue.startTickForRequest).
 */
export async function playTick(...turns: (() => void | Promise<void>)[]): Promise<void> {
    turnClock.tick++;
    turnClock.inProgress = true;
    try {
        for (const turn of turns) {
            await turn();
        }
        await flushPromises();
    } finally {
        turnClock.inProgress = false;
    }
}

/**
 * Builds a fake actor wired up with a real TickQueue and a real DelayManager, for testing the
 * two together rather than in isolation.
 *
 * `advance` mirrors `Actor.tick()`, which counts delays down before processing the queue, and then
 * lets promise callbacks run so a script awaiting a task can queue its next one — which is how the
 * game loop behaves across ticks. Each tick is played on the turn clock (`playTick`); anything a test
 * does between its `advance` calls is input between ticks.
 *
 * `duringTick` runs inside the first tick, after the delay has counted down and before the queue is
 * processed: in the actor's turn, before its queue's.
 */
export function createActorHarness(type: ActorType = 'player') {
    const mock = createMockActor(type);
    const actor = mock.actor as unknown as { tickQueue: TickQueue; delayManager: DelayManager };

    const tickQueue = new TickQueue(mock.actor);
    actor.tickQueue = tickQueue;
    actor.delayManager = new DelayManager(mock.actor);

    const { delayManager } = actor;

    const tick = (duringTick?: () => void): void => {
        delayManager.tick();
        duringTick?.();
        tickQueue.tick();
    };

    const advance = async (ticks = 1, duringTick?: () => void): Promise<void> => {
        for (let i = 0; i < ticks; i++) {
            await playTick(() => tick(i === 0 ? duringTick : undefined));
        }
    };

    return { ...mock, tickQueue, delayManager, tick, advance };
}

/**
 * Records how a promise settled without leaving an unhandled rejection behind.
 *
 * Interruptions reject with a bare string, so the recorded reason is the string itself.
 */
export function track(promise: Promise<void>) {
    const settled = { resolved: false, rejected: false, reason: undefined as unknown };

    promise.then(
        () => {
            settled.resolved = true;
        },
        reason => {
            settled.rejected = true;
            settled.reason = reason;
        },
    );

    return settled;
}
