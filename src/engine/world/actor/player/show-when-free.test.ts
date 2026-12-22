import { TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { createMockActor, flushPromises } from '@engine/world/actor/utils/_testing';
import { Player } from './player';

/** A quest's scroll or a level-up, shown on the player's next turn with nothing else open. */
describe('what is shown once the player is free', () => {
    let queue: TickQueue;
    let modal: boolean;
    const show = jest.fn();
    const ask = () =>
        void Player.prototype.showWhenFree.call(
            { tickQueue: queue, conversationOpen: () => false, interfaceState: { hasModalOpen: () => modal } } as unknown as Player,
            show,
        );

    const turn = async (tick: number, during?: () => void): Promise<void> => {
        turnClock.tick = tick;
        turnClock.inProgress = true;
        queue.tick();
        during?.();
        await flushPromises();
        turnClock.inProgress = false;
    };

    beforeEach(async () => {
        show.mockClear();
        modal = false;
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

    it('comes the tick after, asked in the player’s own turn', async () => {
        await turn(2, ask);
        expect(show).not.toHaveBeenCalled();
        await turn(3);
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
