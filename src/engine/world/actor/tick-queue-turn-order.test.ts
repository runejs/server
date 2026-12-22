import { QueueType, TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { createMockActor, flushPromises, track } from '@engine/world/actor/utils/_testing';

/**
 * A request counts from the tick the script that makes it is played in, so a delay of N lands N ticks on as the
 * game's queue delays do. One made during the world's turns before the queue's own turn (an NPC hitting a player:
 * NPCs go first), or between ticks (a click, played in the coming tick), starts one on from the queue's counter; one
 * made in or after the queue's turn counts from the counter.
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

    it('counts a request between ticks from the coming tick, the one its script is played in', async () => {
        const task = track(queue.requestTicks({ ticks: 2, type: QueueType.WEAK }));
        await worldTick(2);
        await worldTick(3);
        expect(task.resolved).toBe(false);
        await worldTick(4);
        expect(task.resolved).toBe(true);
    });

    it('lands a zero delay between ticks in the coming tick', async () => {
        const task = track(queue.requestTicks({ ticks: 0, type: QueueType.WEAK }));
        await worldTick(2);
        expect(task.resolved).toBe(true);
    });

    it("lands a click's wait where the same wait made in the coming tick's own turn lands", async () => {
        // A click between ticks 1 and 2
        const clicked = track(queue.requestTicks({ ticks: 3, type: QueueType.WEAK }));
        // The same wait asked for in tick 2, once the queue has had its turn
        turnClock.tick = 2;
        turnClock.inProgress = true;
        queue.tick();
        const inTurn = track(queue.requestTicks({ ticks: 3, type: QueueType.WEAK }));
        await flushPromises();
        turnClock.inProgress = false;

        await worldTick(3);
        await worldTick(4);
        expect([clicked.resolved, inTurn.resolved]).toEqual([false, false]);
        await worldTick(5);
        expect([clicked.resolved, inTurn.resolved]).toEqual([true, true]);
    });

    it('counts a wait a script queues as it goes on in its turn from that turn, after a click started it', async () => {
        // A batch started from a click: a first wait of two, then waits of three from where each left off
        const made: number[] = [];
        let tick = 1;
        const batch = (async () => {
            await queue.requestTicks({ ticks: 2, type: QueueType.WEAK });
            made.push(tick);
            await queue.requestTicks({ ticks: 3, type: QueueType.WEAK });
            made.push(tick);
        })();
        batch.catch(() => undefined);
        for (tick = 2; tick <= 7; tick++) {
            await worldTick(tick);
        }
        // Played in tick 2: the first piece on 4, the next three after
        expect(made).toEqual([4, 7]);
    });

    it("counts an NPC's first turn in the world, whose loops start with it and not from input", async () => {
        queue = new TickQueue(createMockActor('npc').actor);
        const hunt = track(queue.requestTicks({ ticks: 1 }));
        await worldTick(2);
        expect(hunt.resolved).toBe(true);

        // Input that has it do something later is played in the coming tick, as a player's is
        const told = track(queue.requestTicks({ ticks: 1 }));
        await worldTick(3);
        expect(told.resolved).toBe(false);
        await worldTick(4);
        expect(told.resolved).toBe(true);
    });
});
