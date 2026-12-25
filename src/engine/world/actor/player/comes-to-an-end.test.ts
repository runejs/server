import { activeWorld } from '@engine/world';
import { LINK_DEAD_TICKS, Player } from './player';

jest.mock('@engine/world', () => ({ activeWorld: { ticks: jest.fn(() => Promise.resolve()) } }));

/** What has begun with a player is let come to its end before they leave the world. */
describe('a player who is leaving', () => {
    const ticks = jest.mocked(activeWorld.ticks);
    const closeAllSlots = jest.fn();
    /** A player held by a script for so many ticks, a box open or not. */
    const player = (heldFor: number, box = false): Player =>
        Object.assign(Object.create(Player.prototype), {
            active: true,
            delayManager: { isDelayed: () => ticks.mock.calls.length < heldFor },
            interfaceState: { hasModalOpen: () => false, widgetOpen: (slot: string) => box && slot === 'chatbox', closeAllSlots },
        });

    beforeEach(() => jest.clearAllMocks());

    it('goes at once when nothing holds them', async () => {
        await player(0).comesToAnEnd();
        expect(ticks).not.toHaveBeenCalled();
        expect(closeAllSlots).not.toHaveBeenCalled();
    });

    it('has their box shut, and gives a tick to what waited on it', async () => {
        await player(0, true).comesToAnEnd();
        expect(closeAllSlots).toHaveBeenCalledTimes(1);
        expect(ticks).toHaveBeenCalledTimes(1);
    });

    it('waits for a script that holds them, and not for ever', async () => {
        await player(8).comesToAnEnd();
        expect(ticks).toHaveBeenCalledTimes(8);
        ticks.mockClear();
        await player(Number.POSITIVE_INFINITY).comesToAnEnd();
        expect(ticks).toHaveBeenCalledTimes(LINK_DEAD_TICKS);
    });
});
