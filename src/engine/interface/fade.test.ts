import type { Player } from '@engine/world/actor/player/player';
import { darken, hideInTheDark, lighten, setDarkness } from './fade';
import { InterfaceState } from './interface-state';

/** The world's clock, moved by the tests: each `ticks` waits for so many a `tick()`. */
const mockWaiting: { ticks: number; resolve: () => void }[] = [];
let mockOnline = true;
jest.mock('@engine/world', () => ({
    activeWorld: {
        playerOnline: () => mockOnline,
        ticks: (ticks: number) => new Promise<void>(resolve => mockWaiting.push({ ticks, resolve })),
    },
}));

const tick = async (count = 1): Promise<void> => {
    for (let i = 0; i < count; i++) {
        for (const waiting of mockWaiting.splice(0)) {
            waiting.ticks--;
            if (waiting.ticks <= 0) {
                waiting.resolve();
            } else {
                mockWaiting.push(waiting);
            }
        }
        // All that follows from the tick runs before the next
        await new Promise(resolve => setImmediate(resolve));
    }
};

/** What the client is sent, against the 435's own widgets, item and animations. */
describe('the fade', () => {
    const FADE = 120;
    const BLACK = 317;
    const NOTHING = -1;
    const TO_BLACK = ['item 4032 in 120:0 at 1000', 'animation 1377 on 120:0', FADE];
    const FROM_BLACK = ['item 4032 in 120:0 at 1000', 'animation 1378 on 120:0', FADE];
    let sent: (string | number)[];
    let player: Player;

    beforeEach(() => {
        mockWaiting.splice(0);
        mockOnline = true;
        sent = [];
        const outgoingPackets = {
            showScreenOverlayWidget: (widget: number) => sent.push(widget),
            setItemOnWidget: (widget: number, child: number, item: number, zoom: number) =>
                sent.push(`item ${item} in ${widget}:${child} at ${zoom}`),
            playWidgetAnimation: (widget: number, child: number, animation: number) =>
                sent.push(`animation ${animation} on ${widget}:${child}`),
        };
        const fake = { outgoingPackets } as unknown as Player;
        player = Object.assign(fake, { interfaceState: new InterfaceState(fake) });
    });

    it('is left to the client, which has it black on the third tick', async () => {
        const dark = jest.fn();
        void darken(player).then(dark);
        await tick(2);
        expect(dark).not.toHaveBeenCalled();
        await tick();
        expect(dark).toHaveBeenCalled();
        expect(sent).toEqual(TO_BLACK);
    });

    it('is taken off when the animation has let go of it, should nobody have ended it', async () => {
        void darken(player);
        await tick(28);
        expect(sent).toEqual(TO_BLACK);
        await tick();
        expect(sent).toEqual([...TO_BLACK, NOTHING]);
    });

    it('leaves alone a dark that lasts', async () => {
        void darken(player);
        await tick(3);
        setDarkness(player, 4);
        await tick(100);
        expect(sent).toEqual([...TO_BLACK, BLACK]);
    });

    it('comes back from black, and is taken off', async () => {
        setDarkness(player, 4);
        void lighten(player);
        await tick(3);
        expect(sent).toEqual([BLACK, ...FROM_BLACK, NOTHING]);
    });

    it('is over once it is lifted in the middle', async () => {
        void darken(player);
        await tick(2);
        setDarkness(player, 0);
        await tick(40);
        expect(sent).toEqual([...TO_BLACK, NOTHING]);
        expect(player.interfaceState.screenOverlayWidget).toBeNull();
    });

    it('does not lift a dark that came down in the middle of its light, but for its own end', async () => {
        void lighten(player);
        await tick();
        void darken(player);
        await tick(28);
        expect(sent).toEqual([...FROM_BLACK, ...TO_BLACK]);
        await tick();
        expect(sent).toEqual([...FROM_BLACK, ...TO_BLACK, NOTHING]);
    });

    it('hides a change two ticks into it, runs on over it, and starts to come back a tick later', async () => {
        const hidden = hideInTheDark(player, 1, () => sent.push('changed'));
        await tick(2);
        expect(sent).toEqual([...TO_BLACK, 'changed']);
        await tick();
        await expect(hidden).resolves.toBe(true);
        expect(sent).toEqual([...TO_BLACK, 'changed', ...FROM_BLACK]);
        await tick(3);
        expect(sent).toEqual([...TO_BLACK, 'changed', ...FROM_BLACK, NOTHING]);
    });

    it('may come back in the tick of the change, from black', async () => {
        void hideInTheDark(player, 0, () => sent.push('changed'));
        await tick(2);
        expect(sent).toEqual([...TO_BLACK, 'changed', ...FROM_BLACK]);
        await tick(3);
        expect(sent).toEqual([...TO_BLACK, 'changed', ...FROM_BLACK, NOTHING]);
    });

    it('changes nothing for a player who has left', async () => {
        const change = jest.fn();
        const hidden = hideInTheDark(player, 1, change);
        mockOnline = false;
        await tick(5);
        await expect(hidden).resolves.toBe(false);
        expect(change).not.toHaveBeenCalled();
    });
});
