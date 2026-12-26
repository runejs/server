import { QueueType, TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { createMockActor, flushPromises } from '@engine/world/actor/utils/_testing';
import { Subject } from 'rxjs';
import { Player } from './player';

/** A quest's scroll or a level-up, shown on the player's next turn with nothing else open. */
describe('what is shown once the player is free', () => {
    let queue: TickQueue;
    let modal: boolean;
    let chatbox: boolean;
    let closed: Subject<unknown>;
    const show = jest.fn();
    const ask = (wait: 0 | 1 = 0, goesOnFromPause = false) =>
        void Player.prototype.showWhenFree.call(
            {
                tickQueue: queue,
                interfaceState: { hasModalOpen: () => modal, widgetOpen: () => chatbox, closed },
                goesOnFromPause,
            } as unknown as Player,
            show,
            { wait },
        );

    /** Whatever is open is gone, as the interface state tells of it. */
    const closes = (): void => {
        modal = false;
        chatbox = false;
        closed.next({});
    };

    const turn = async (tick: number, during?: () => void): Promise<void> => {
        turnClock.tick = tick;
        turnClock.inProgress = true;
        queue.tick();
        during?.();
        // What the queue brings, and what waits for all of that
        await flushPromises();
        await flushPromises();
        turnClock.inProgress = false;
    };

    beforeEach(async () => {
        show.mockClear();
        modal = false;
        chatbox = false;
        closed = new Subject();
        queue = new TickQueue(createMockActor('player').actor);
        await turn(1);
    });

    afterEach(() => {
        turnClock.inProgress = false;
    });

    it('comes in the tick the click that asked for it is played in', async () => {
        ask();
        expect(show).not.toHaveBeenCalled();
        await turn(2);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('comes the tick after, asked by what was clicked in the player’s own turn', async () => {
        await turn(2, () => ask());
        expect(show).not.toHaveBeenCalled();
        await turn(3);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('comes in the same tick, asked by a script that goes on from its pause, once that has done what it does there', async () => {
        await turn(2, () => {
            ask(0, true);
            expect(show).not.toHaveBeenCalled();
        });
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('waits for the box such a script leaves open', async () => {
        await turn(2, () => {
            ask(0, true);
            chatbox = true;
        });
        await turn(3);
        expect(show).not.toHaveBeenCalled();
        chatbox = false;
        await turn(4);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it("comes in the player's turn of the same tick, asked in another's before it", async () => {
        turnClock.tick = 2;
        turnClock.inProgress = true;
        ask();
        await turn(2);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('comes the tick after a pause, when a level-up', async () => {
        await turn(2, () => ask(1, true));
        expect(show).not.toHaveBeenCalled();
        await turn(3);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['by a click', () => ask(1)],
        ["in the player's own turn", null],
    ])('comes the tick after, when a level-up is asked for %s', async (_how, click) => {
        click?.();
        await turn(2, click ? undefined : () => ask(1));
        expect(show).not.toHaveBeenCalled();
        await turn(3);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('comes a tick after the box in its way is clicked away, when a level-up', async () => {
        modal = true;
        ask(1);
        await turn(2);
        await turn(3);
        closes();
        await turn(4);
        expect(show).not.toHaveBeenCalled();
        await turn(5);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it("does not open one level-up over another's box, but a tick after it is gone (OSRS cap70 t3458)", async () => {
        const second = jest.fn();
        ask(1);
        void Player.prototype.showWhenFree.call(
            { tickQueue: queue, interfaceState: { hasModalOpen: () => modal, widgetOpen: () => chatbox, closed } } as unknown as Player,
            second,
            { wait: 1 },
        );
        show.mockImplementationOnce(() => (chatbox = true));
        await turn(2);
        await turn(3);
        await turn(4);
        expect([show.mock.calls.length, second.mock.calls.length]).toEqual([1, 0]);
        closes();
        await turn(5);
        expect(second).not.toHaveBeenCalled();
        await turn(6);
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('comes a tick after the screen that held it back in the queue is closed, not in the same', async () => {
        const { actor, hasModalOpenMock } = createMockActor('player');
        hasModalOpenMock.mockImplementation(() => modal);
        queue = new TickQueue(actor);
        await turn(1);
        ask(1);
        modal = true;
        await turn(2);
        await turn(3);
        closes();
        await turn(4);
        expect(show).not.toHaveBeenCalled();
        await turn(5);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('comes in the tick of the blow that shuts the screen in its way, when a level-up (zmYEl97Smxs, 21 July 2006)', async () => {
        const { actor, hasModalOpenMock } = createMockActor('player');
        hasModalOpenMock.mockImplementation(() => modal);
        queue = new TickQueue(actor);
        await turn(1);
        ask(1);
        modal = true;
        await turn(2);
        await turn(3);
        // NPCs strike before the player's turn
        turnClock.tick = 4;
        turnClock.inProgress = true;
        closes();
        await turn(4);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('stays, when a level-up, though the player strikes back in the same turn, which shuts what is open', async () => {
        show.mockImplementationOnce(() => (chatbox = true));
        ask(1);
        await turn(2);
        const strikesBack = async (): Promise<void> => {
            await queue.requestTicks({ ticks: 1 });
            for (let calls = 0; calls < 20; calls++) {
                await Promise.resolve();
            }
            if (chatbox) {
                closes();
            }
        };
        void strikesBack();
        await turn(3);
        expect([show.mock.calls.length, chatbox]).toEqual([1, true]);
    });

    it('waits again for a box that opens meanwhile', async () => {
        modal = true;
        ask(1);
        await turn(2);
        await turn(3);
        closes();
        await turn(4);
        modal = true;
        await turn(5);
        await turn(6);
        expect(show).not.toHaveBeenCalled();
        closes();
        await turn(7);
        await turn(8);
        expect(show).toHaveBeenCalledTimes(1);
    });

    it('waits for a screen to be closed', async () => {
        modal = true;
        ask();
        await turn(2);
        await turn(3);
        expect(show).not.toHaveBeenCalled();
        modal = false;
        await turn(4);
        expect(show).toHaveBeenCalledTimes(1);
    });
});

/** Someone gathering, or in the middle of a batch, as levels are gained: whose turn waits for which box. */
describe('levels gained in the middle of a batch', () => {
    let player: Player;
    let queue: TickQueue;
    let closed: Subject<unknown>;
    let box: string | null;
    let turns: string[];

    const gains = (skill: string): void =>
        void player.showWhenFree(
            () => {
                box = skill;
                player.interrupt('interface');
            },
            { wait: 1, isOfALevel: true },
        );
    const reads = (): void => {
        box = null;
        closed.next({});
    };
    /** One turn a tick for as long as nothing ends it. */
    const batch = async (): Promise<void> => {
        try {
            for (;;) {
                await queue.requestTicks({ ticks: 1, type: QueueType.BATCH });
                turns.push('made');
            }
        } catch {
            turns.push('ended');
        }
    };
    /** Plays the next tick: what was made in it, and the box that stands after it. */
    const tick = async (): Promise<[string[], string | null]> => {
        turns = [];
        turnClock.tick++;
        turnClock.inProgress = true;
        queue.tick();
        await flushPromises();
        await flushPromises();
        turnClock.inProgress = false;
        return [turns, box];
    };

    beforeEach(async () => {
        box = null;
        turns = [];
        closed = new Subject();
        const { actor } = createMockActor('player');
        const interfaceState = {
            closed,
            hasModalOpen: () => false,
            widgetOpen: () => box !== null,
            get tellsOfALevel() {
                return box !== null;
            },
        };
        // The player's own rules for what is shown when, on an actor with no world
        const own = { ...actor, interfaceState, goesOnFromPause: false, levelsToTell: 0, levelsWaitFor: 0 };
        player = Object.create(
            Player.prototype,
            Object.fromEntries(Object.entries(own).map(([name, value]) => [name, { value, writable: true, configurable: true }])),
        );
        queue = new TickQueue(player);
        Object.defineProperty(player, 'tickQueue', { value: queue });
        await tick();
        void batch();
        // Asked for between two ticks, it counts from the coming one
        await tick();
    });

    afterEach(() => {
        turnClock.inProgress = false;
        queue.destroy();
    });

    it('has the second box wait for the first, and the batch for both', async () => {
        expect(await tick()).toEqual([['made'], null]);
        gains('attack');
        gains('strength');
        await tick();
        expect(await tick()).toEqual([[], 'attack']);
        expect(await tick()).toEqual([[], 'attack']);
        reads();
        // The tick between the two, in which nothing stands
        expect(await tick()).toEqual([[], null]);
        expect(await tick()).toEqual([[], 'strength']);
        expect(await tick()).toEqual([[], 'strength']);
        reads();
        expect(await tick()).toEqual([['made'], null]);
        expect(await tick()).toEqual([['made'], null]);
    });

    it('ends all of it when the player logs out, the box open', async () => {
        gains('attack');
        gains('strength');
        await tick();
        expect(await tick()).toEqual([[], 'attack']);
        turns = [];
        queue.destroy();
        await flushPromises();
        expect(turns).toEqual(['ended']);
        reads();
        expect(await tick()).toEqual([[], null]);
        expect(player.hearsOfALevel).toBe(false);
    });

    it('goes on with the work whose levels are told after it', async () => {
        await player.tellsLevelsAfter(async () => {
            gains('smithing');
            await tick();
            expect(await tick()).toEqual([['made'], null]);
            expect(await tick()).toEqual([['made'], null]);
        });
        await tick();
        expect(box).toBe('smithing');
    });
});
