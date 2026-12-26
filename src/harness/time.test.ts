import { InterfaceState } from '@engine/interface/interface-state';
import { type ClientLink, Lockstep } from './time';
import { watchWindows, windowFaults } from './util/window-faults';

jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
jest.mock('@engine/config/config-handler', () => ({ widgets: { reportAbuse: 314, welcomeScreen: 378 }, xteaRegions: {} }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

/** A client that answers a `look` with this, or rejects it, and takes its ticks. */
const clientThatShows = (look: () => unknown): ClientLink['client'] =>
    ({
        call: async (op: string) => (op === 'look' ? look() : { bytesSent: 0, observations: [], inGame: true }),
    }) as unknown as ClientLink['client'];

describe('the windows the clock watches', () => {
    const world = { currentTick: 1 };
    const tickDriver = { advance: async () => undefined };
    const clock = (look: () => unknown) => {
        const outgoingPackets = new Proxy({ packetQueue: [] }, { get: (own, name) => Reflect.get(own, name) ?? (() => undefined) });
        const state = new InterfaceState({ outgoingPackets, interrupt: () => undefined } as never);
        const windows = jest.fn((): InterfaceState | null => state);
        const link: ClientLink = { client: clientThatShows(look), socket: () => null, windows };
        return { state, windows, time: new Lockstep(world as never, tickDriver as never, link) };
    };
    const NOTHING = { screen: null, tabArea: null, chatbox: null, fullscreen: null, dialogue: null, walkable: null };

    beforeEach(watchWindows);

    it('are told of a client in the game', async () => {
        const { time } = clock(() => ({ interfaces: { ...NOTHING, screen: 399 } }));
        await time.advance(3);
        expect(windowFaults()).toEqual({ left: ['399 in screen'], lost: [] });
    });

    it.each([
        // Back at the login screen it still answers, and has nothing of the game to tell
        ['has left the game', () => ({ status: 10 })],
        [
            'is gone',
            () => {
                throw new Error('The client process has exited.');
            },
        ],
    ])('are not asked of one that %s, whose player the server still has', async (_, look) => {
        const { time, state } = clock(look);
        state.openWidget(12, { slot: 'screen' });
        await time.advance(6);
        state.closeAllSlots();
        await time.advance(6);
        await time.lookAtWindows();
        expect(windowFaults()).toEqual({ left: [], lost: [] });
    });

    it('are nobody’s while the player is not in the world', async () => {
        const { time, windows } = clock(() => ({ interfaces: { ...NOTHING, screen: 399 } }));
        windows.mockReturnValue(null);
        await time.advance(6);
        await time.lookAtWindows();
        expect(windowFaults()).toEqual({ left: [], lost: [] });
    });
});
