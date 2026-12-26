import { InterfaceState } from '@engine/interface/interface-state';
import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import {
    WindowWatch,
    type Windows,
    asTheWorldsTick,
    compareWindows,
    leftOnPurpose,
    tellWindowFaults,
    watchWindows,
    windowFaults,
} from './window-faults';

jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
jest.mock('@engine/config/config-handler', () => ({ widgets: { reportAbuse: 314, welcomeScreen: 378 }, xteaRegions: {} }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

const NONE: Windows = { fullscreen: null, screen: null, tabarea: null, chatbox: null, dialogue: null, overlay: null };

/** A player's windows with a client that shows what it is given to show. */
const player = () => {
    const packetQueue: Buffer[] = [];
    /** Sent at once, until a test posts for itself. */
    let holds = false;
    const queue = ({ packetId }: { packetId: number }) => void (holds && packetQueue.push(Buffer.from([packetId])));
    const outgoingPackets = Object.assign(Object.create(OutboundPacketHandler.prototype), { queue, packetQueue });
    const state = new InterfaceState({ outgoingPackets, interrupt: () => undefined } as never);
    let shown: Windows | null = NONE;
    const asked = jest.fn(async () => shown);
    const watch = new WindowWatch(asked);
    return {
        state,
        asked,
        watch,
        /** What waits goes out, and from now on only so. */
        posts: () => {
            holds = true;
            packetQueue.length = 0;
        },
        shows: (windows: Partial<Windows> | null) => (shown = windows && { ...NONE, ...windows }),
        ticks: async (ticks: number) => {
            for (let tick = 0; tick < ticks; tick++) {
                await watch.afterTick(state);
            }
        },
    };
};

describe('the windows the server has open, held against those the client shows', () => {
    beforeEach(watchWindows);

    it('are the same for a box answered and taken away, and for a dialogue, an overlay and a screen with its tab', async () => {
        const { state, shows, ticks } = player();
        state.openWidget(12, { slot: 'screen', multi: true });
        state.openWidget(266, { slot: 'tabarea', multi: true });
        state.openScreenOverlayWidget(24);
        shows({ screen: 12, tabarea: 266, overlay: 24 });
        await ticks(5);
        state.closeAllSlots();
        state.openWidget(241, { slot: 'chatbox', multi: true });
        shows({ dialogue: 241, overlay: 24 });
        await ticks(5);
        expect(windowFaults()).toEqual({ left: [], lost: [] });
    });

    it('names the box the server took for closed and told nobody of', async () => {
        const { state, shows, ticks } = player();
        state.openWidget(94, { slot: 'chatbox' });
        shows({ chatbox: 94 });
        await ticks(4);
        state.closeWidget('chatbox');
        await ticks(3);
        expect(windowFaults()).toEqual({ left: ['94 in chatbox'], lost: [] });
    });

    it('names one the client does not show, but not one the player has just clicked shut', async () => {
        const { state, shows, ticks } = player();
        state.openWidget(12, { slot: 'screen' });
        shows({});
        await ticks(3);
        state.closeAllSlots();
        await ticks(6);
        expect(windowFaults().lost).toEqual([]);
        state.openWidget(300, { slot: 'screen' });
        await ticks(5);
        expect(windowFaults()).toEqual({ left: [], lost: ['300 in screen'] });
    });

    it('names a box that stood till the scene cleared the screen by hand, but not one the server itself took away a tick later', async () => {
        const { state, shows, ticks } = player();
        for (const byHand of [false, true]) {
            state.openWidget(94, { slot: 'chatbox' });
            shows({ chatbox: 94 });
            await ticks(4);
            state.closeWidget('chatbox');
            await ticks(1);
            if (byHand) {
                state.closeAllSlots();
            } else {
                await asTheWorldsTick(async () => state.closeAllSlots());
            }
            shows({});
            await ticks(3);
            expect(windowFaults().left).toEqual(byHand ? ['94 in chatbox'] : []);
        }
    });

    it('leaves alone a box that a conversation ends with, though the player clicks on before the client has heard', async () => {
        const { state, shows, ticks } = player();
        state.openWidget(210, { slot: 'chatbox' });
        shows({ chatbox: 210 });
        await ticks(4);
        // The click on its last page, between two ticks, and the next click after it
        state.closeWidget('chatbox');
        state.closeAllSlots();
        await ticks(1);
        state.closeAllSlots();
        shows({});
        await ticks(3);
        expect(windowFaults()).toEqual({ left: [], lost: [] });
        // It is named all the same if the client never takes it away
        state.openWidget(210, { slot: 'chatbox' });
        shows({ chatbox: 210 });
        await ticks(4);
        state.closeAllSlots();
        await ticks(3);
        expect(windowFaults()).toEqual({ left: ['210 in chatbox'], lost: [] });
    });

    it('waits for the post: a box opened and shut between two looks, and one a blow shuts that the scene then clears by hand', async () => {
        const { state, shows, ticks, posts } = player();
        state.openWidget(249, { slot: 'chatbox' });
        posts();
        shows({ chatbox: 249 });
        await ticks(4);
        state.closeAllSlots();
        posts();
        shows({});
        await ticks(1);
        // In the next tick another is opened, sent with it, and shut by a click before anybody looked: nothing open, twice running
        state.openWidget(166, { slot: 'chatbox', multi: true });
        posts();
        shows({ dialogue: 166 });
        state.closeAllSlots();
        await ticks(1);
        expect(windowFaults()).toEqual({ left: [], lost: [] });
        posts();
        shows({});
        await ticks(3);
        // Shut by a blow after the tick's post has gone, and by the scene's hand in the next
        state.openWidget(275, { slot: 'screen' });
        posts();
        shows({ screen: 275 });
        await ticks(4);
        await asTheWorldsTick(async () => state.closeAllSlots());
        await ticks(1);
        state.closeAllSlots();
        posts();
        shows({});
        await ticks(3);
        expect(windowFaults()).toEqual({ left: [], lost: [] });
        // One that stays when all has been sent is named as ever
        state.openWidget(275, { slot: 'screen' });
        posts();
        shows({ screen: 275 });
        await ticks(4);
        state.closeAllSlots();
        await ticks(1);
        posts();
        await ticks(3);
        expect(windowFaults()).toEqual({ left: ['275 in screen'], lost: [] });
    });

    it("asks the client nothing while the server's windows stay as they are", async () => {
        const { state, asked, ticks } = player();
        await ticks(50);
        expect(asked).toHaveBeenCalledTimes(1);
        state.openWidget(12, { slot: 'screen' });
        state.closeAllSlots();
        await ticks(50);
        expect(asked).toHaveBeenCalledTimes(1);
    });

    it('finds at the end what no change told of, but not what the scene itself has just done', async () => {
        const { state, shows, ticks, watch } = player();
        await ticks(5);
        shows({ screen: 399 });
        await watch.atTheEnd(state);
        expect(windowFaults().left).toEqual(['399 in screen']);
        watchWindows();
        state.openWidget(12, { slot: 'screen' });
        await watch.atTheEnd(state);
        expect(windowFaults().left).toEqual([]);
    });

    it('waits for the packet of an overlay lifted in the last tick, at the end and when the scene clears the screen', async () => {
        const { state, shows, ticks, watch } = player();
        state.coverScreen(120);
        shows({ overlay: 120 });
        await ticks(4);
        state.uncoverScreen();
        await ticks(1);
        await watch.atTheEnd(state);
        state.closeAllSlots();
        shows({});
        await ticks(3);
        expect(windowFaults()).toEqual({ left: [], lost: [] });
    });

    it('leaves alone the form the client opens by itself, a client that is gone, and a player who is not in the world', async () => {
        expect(compareWindows(NONE, { ...NONE, screen: 314 })).toEqual({ left: [], lost: [] });
        const { state, shows, ticks, watch } = player();
        state.openWidget(12, { slot: 'screen' });
        shows(null);
        await ticks(6);
        await watch.afterTick(null);
        await watch.atTheEnd(null);
        expect(windowFaults()).toEqual({ left: [], lost: [] });
    });

    describe('at the scene’s end', () => {
        const before = process.env.RUNEJS_WINDOW_FAULTS;
        const found = async (): Promise<void> => {
            const { shows, ticks } = player();
            shows({ screen: 399 });
            await ticks(3);
        };
        afterEach(() => {
            jest.restoreAllMocks();
            if (before === undefined) {
                delete process.env.RUNEJS_WINDOW_FAULTS;
            } else {
                process.env.RUNEJS_WINDOW_FAULTS = before;
            }
        });

        it('are a line in its log, and make it red unless a line is all that is asked for', async () => {
            const said = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
            delete process.env.RUNEJS_WINDOW_FAULTS;
            tellWindowFaults();
            expect(said).not.toHaveBeenCalled();
            await found();
            expect(tellWindowFaults).toThrow(
                '399 in screen: never opened by the server under that number; what it last put there: nothing',
            );
            expect(said).toHaveBeenCalledWith('WINDOW LEFT: 399 in screen\n');
            process.env.RUNEJS_WINDOW_FAULTS = 'line';
            expect(tellWindowFaults).not.toThrow();
        });

        it('say who opened and who shut them', async () => {
            jest.spyOn(process.stdout, 'write').mockReturnValue(true);
            const { state, shows, ticks } = player();
            state.openWidget(94, { slot: 'chatbox' });
            shows({ chatbox: 94 });
            await ticks(4);
            state.closeWidget('chatbox');
            await ticks(3);
            const here = 'src/harness/util/window-faults\\.test\\.ts:\\d+';
            expect(tellWindowFaults).toThrow(new RegExp(`94 in chatbox: opened by ${here}, shut by ${here}`));
        });

        it('say what the server last put there, where the client shows another number', async () => {
            jest.spyOn(process.stdout, 'write').mockReturnValue(true);
            const { state, shows, ticks } = player();
            state.openWidget(undefined as never, { slot: 'tabarea', multi: true });
            shows({ tabarea: 0 });
            await ticks(4);
            expect(tellWindowFaults).toThrow(
                /0 in tabarea: never opened .*; what it last put there: undefined by src\/harness\/util\/window-faults\.test\.ts:\d+/,
            );
        });

        it('are not told of one that is meant to stay', async () => {
            leftOnPurpose('399 in screen');
            await found();
            expect(windowFaults().left).toEqual([]);
            expect(tellWindowFaults).not.toThrow();
        });
    });
});
