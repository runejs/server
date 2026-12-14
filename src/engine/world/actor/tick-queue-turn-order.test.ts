import { QueueType, TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { createMockActor, flushPromises, track } from '@engine/world/actor/utils/_testing';

/**
 * A request made on a queue during the world's turns, before that queue's own turn in the tick (an NPC hitting a
 * player: NPCs go first), counts from this tick, so a delay of N lands N ticks on as the game's queue delays do.
 * Requests between ticks, and on a queue that has had its turn, count from its counter as before.
 */
describe('a request across the turn order', () => {
    let queue: TickQueue;

    /**
     * One world tick: the turns open, `before` runs ahead of this queue's turn, the queue takes its turn, the turns
     * close.
     */
    const worldTick = async (tick: number, before?: () => void): Promise<void> => {
        turnClock.tick = tick;
        turnClock.inProgress = true;
        before?.();
        queue.tick();
        await flushPromises();
        turnClock.inProgress = false;
    };

    beforeEach(async () => {
        queue = new TickQueue(createMockActor('player').actor);
        await worldTick(1);
    });

    afterEach(() => {
        turnClock.inProgress = false;
    });

    it('lands a zero delay in the same tick, as before', async () => {
        let task!: ReturnType<typeof track>;
        await worldTick(2, () => {
            task = track(queue.requestTicks({ ticks: 0, type: QueueType.SOFT }));
        });
        expect(task.resolved).toBe(true);
    });

    it('lands a delay of three on the third tick after the one it was made in', async () => {
        let task!: ReturnType<typeof track>;
        await worldTick(2, () => {
            task = track(queue.requestTicks({ ticks: 3, type: QueueType.SOFT }));
        });
        await worldTick(3);
        await worldTick(4);
        expect(task.resolved).toBe(false);
        await worldTick(5);
        expect(task.resolved).toBe(true);
    });

    it('counts a request made after the queue has had its turn from its counter, as before', async () => {
        await worldTick(2);
        turnClock.inProgress = true;
        const task = track(queue.requestTicks({ ticks: 3, type: QueueType.SOFT }));
        turnClock.inProgress = false;
        await worldTick(3);
        await worldTick(4);
        expect(task.resolved).toBe(false);
        await worldTick(5);
        expect(task.resolved).toBe(true);
    });

    it('counts a request between ticks from its counter, as before', async () => {
        const task = track(queue.requestTicks({ ticks: 2, type: QueueType.SOFT }));
        await worldTick(2);
        expect(task.resolved).toBe(false);
        await worldTick(3);
        expect(task.resolved).toBe(true);
    });
});
