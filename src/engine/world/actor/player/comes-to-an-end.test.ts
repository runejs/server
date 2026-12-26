import { activeWorld } from '@engine/world';
import { FINISHED_BY_TICKS, LINK_DEAD_TICKS, Player, holdLostPlayers } from './player';

jest.mock('@engine/world', () => ({ activeWorld: { ticks: jest.fn(() => Promise.resolve()) } }));

/** What has begun with a player is let come to its end before they leave the world. */
describe('a player who is leaving', () => {
    const ticks = jest.mocked(activeWorld.ticks);
    const closeAllSlots = jest.fn();
    /** A player held by a script for so many ticks, a box open or not. */
    const player = (heldFor: number, box = false, playsFor = 0): Player =>
        Object.assign(Object.create(Player.prototype), {
            active: true,
            lock: {
                get playingOut() {
                    return ticks.mock.calls.length < playsFor;
                },
            },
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

    it('has an obstacle or a journey play out, and not for ever', async () => {
        await player(0, false, 12).comesToAnEnd();
        expect(ticks).toHaveBeenCalledTimes(12);
        ticks.mockClear();
        await player(0, false, Number.POSITIVE_INFINITY).comesToAnEnd();
        expect(ticks).toHaveBeenCalledTimes(LINK_DEAD_TICKS);
    });

    it('is let go though shutting the box fails', async () => {
        closeAllSlots.mockImplementationOnce(() => {
            throw new Error('a listener');
        });
        await expect(player(0, true).comesToAnEnd()).resolves.toBeUndefined();
    });
});

/** Whatever holds a player whose window was shut, it does not hold them for good. */
describe('a player whose connection is lost', () => {
    const ticks = jest.mocked(activeWorld.ticks);
    const logout = jest.fn();
    let closes: jest.Mock;
    const lost = async (
        is: { delayed?: boolean; box?: boolean; encounter?: boolean },
        meanwhile: (player: Player, tick: number) => void = () => undefined,
    ): Promise<void> => {
        const player: Player = Object.assign(Object.create(Player.prototype), {
            active: true,
            _linkDead: false,
            username: 'somebody',
            lock: { has: () => is.encounter === true },
            delayManager: { isDelayed: () => is.delayed === true },
            interfaceState: { hasModalOpen: () => false, widgetOpen: () => is.box === true, closeAllSlots: closes },
            logout,
        });
        ticks.mockImplementation(async () => meanwhile(player, ticks.mock.calls.length));
        player.connectionLost();
        for (let turn = 0; turn < 10 * FINISHED_BY_TICKS && logout.mock.calls.length === 0; turn++) {
            await Promise.resolve();
        }
    };

    beforeEach(() => {
        jest.clearAllMocks();
        closes = jest.fn();
    });
    afterEach(() => holdLostPlayers('test', { keeps: () => false }));

    it('is gone at once when nothing goes on with them', async () => {
        await lost({});
        expect(logout).toHaveBeenCalledTimes(1);
        expect(ticks).not.toHaveBeenCalled();
    });

    it.each([
        ['a script that never lets go', { delayed: true }],
        ['an encounter without an end', { encounter: true }],
    ])('is gone after a minute of %s', async (_name, is) => {
        await lost(is);
        expect(logout).toHaveBeenCalledTimes(1);
        expect(ticks).toHaveBeenCalledTimes(LINK_DEAD_TICKS);
    });

    it('has a whole minute again when the connection of a client that came back is lost at once', async () => {
        const CAME_BACK = 10;
        await lost({ encounter: true }, (player, tick) => {
            if (tick === CAME_BACK) {
                Object.assign(player, { _linkDead: false, _socket: {} });
                player.connectionLost();
            }
        });
        expect(logout).toHaveBeenCalledTimes(1);
        expect(ticks).toHaveBeenCalledTimes(CAME_BACK + LINK_DEAD_TICKS);
    });

    it('is gone in the end from a death that never finishes', async () => {
        holdLostPlayers('test', { keeps: () => false, finishes: () => true });
        await lost({});
        expect(logout).toHaveBeenCalledTimes(1);
        expect(ticks).toHaveBeenCalledTimes(FINISHED_BY_TICKS);
    });

    it('is gone though shutting their box, or what holds them, fails', async () => {
        closes.mockImplementationOnce(() => {
            throw new Error('a listener');
        });
        await lost({ box: true });
        expect(logout).toHaveBeenCalledTimes(1);
        logout.mockClear();
        holdLostPlayers('test', {
            keeps: () => {
                throw new Error('a hold');
            },
        });
        await lost({});
        expect(logout).toHaveBeenCalledTimes(1);
    });
});
