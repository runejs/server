import { update } from '@plugins/quests/haunted-mine/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { SentToPlayer } from './util/sent';
import { Walker } from './util/walker/walker';

/**
 * Haunted Mine: START with the points wrong. The cart sinks in one of five places, or comes back to where it set off. One of the five is
 * recorded, tick by tick: OSRS recording 1846, t5037 to t5046, the cart in the water at 2789,4527. The others go by the same offsets, as in Lost
 * City 289.
 */
describe('Haunted Mine: the points wrong', () => {
    const BITS_VARP = 383;
    const FUNGUS_IN_NEAR_CART = 11;
    const BOARD = 144;
    const START = 221;
    const POINTS_BOARD = { x: 2769, y: 4522 };
    const FLOODED_CART = 4945;
    const Sound = { setsOff: 1602, sinks: 1658 } as const;
    const SUNK = 'Oh dear, the mine cart seems to have sunk.';
    const BACK = "How useful, it's come right back to where it started.";
    const LEVERS = ['leverA', 'leverB', 'leverC', 'leverD', 'leverE', 'leverI', 'leverJ', 'leverK'] as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    /** What the player is told, by the clock of what is sent: the journal counts what comes between two ticks to the coming one. */
    const lines: { tick: number; line: string }[] = [];
    let sent: SentToPlayer;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1846, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2769, y: 4521 }, skills: { hitpoints: 99, defence: 99 }, quests: { 'rs:haunted_mine': 4 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        const { sendMessage } = walker.me;
        walker.me.sendMessage = ((said: string | string[], ...rest: []) => {
            [said].flat().forEach(line => lines.push({ tick: scene.world.currentTick, line }));
            return sendMessage.call(walker.me, said, ...rest);
        }) as never;
        sent = new SentToPlayer(walker.me, scene.world);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** START with these levers over, and the fungus in the cart: all that comes, by the ticks from the first view. */
    const sendsOff = async (over: string) => {
        const levers = Object.fromEntries(LEVERS.map(lever => [lever, over.includes(lever.slice(-1))]));
        update(walker.me, { pointsThrown: true, ...levers, fungusInNearCart: true });
        await walker.use('Points settings', 'Check', { near: POINTS_BOARD });
        await walker.window();
        sent.cameras.splice(0);
        sent.cameraResets.splice(0);
        sent.sounds.splice(0);
        sent.locs.splice(0);
        lines.splice(0);
        await player.click(`widget:${(BOARD << 16) | START}`);
        const boards: number[] = [];
        for (let tick = 0; tick < 14; tick++) {
            await walker.step();
            if ((await player.interfaces()).interfaces.screen === BOARD) {
                boards.push(scene.world.currentTick - 1);
            }
        }
        const [{ tick: start }] = sent.cameras;
        const since = (tick: number) => tick - start;
        const fungus = (((await player.varp(BITS_VARP)).value >> FUNGUS_IN_NEAR_CART) & 1) === 1;
        await walker.closeScreen();
        return {
            views: sent.cameras.map(({ tick, kind, x, y, height, base, scale }) => [since(tick), kind, x, y, height, base, scale]),
            resets: sent.cameraResets.map(since),
            boards: boards.map(since).filter(tick => tick > 0),
            soundsOf: (id: number) => sent.sounds.filter(sound => sound.id === id).map(({ tick }) => since(tick)),
            carts: sent.locs.filter(({ id, kind }) => id === FLOODED_CART && kind === 'set').map(({ tick, x, y }) => [since(tick), x, y]),
            said: (line: string) => lines.filter(each => each.line === line).map(({ tick }) => since(tick)),
            fungus,
        };
    };

    it('sinks it at 2789,4527 as recorded', async () => {
        const seen = await sendsOff('I');
        expect(seen.views).toEqual([
            [0, 'move', 2777, 4511, 400, 0, 100],
            [0, 'look', 2778, 4506, 100, 0, 100],
            [1, 'move', 2777, 4514, 400, 1, 10],
            [1, 'look', 2778, 4509, 100, 1, 10],
            [4, 'move', 2789, 4531, 400, 0, 100],
            [4, 'look', 2788, 4527, 100, 0, 100],
            [6, 'move', 2790, 4531, 400, 1, 10],
            [6, 'look', 2789, 4527, 100, 1, 10],
        ]);
        expect(seen.resets).toEqual([9]);
        // Away while the cart is to be seen, and back with the line
        expect(seen.boards.slice(0, 3)).toEqual([4, 5, 9]);
        expect([seen.soundsOf(Sound.setsOff), seen.soundsOf(Sound.sinks)]).toEqual([[1], [6]]);
        expect(seen.carts).toEqual([[6, 2789, 4527]]);
        expect([seen.said(SUNK), seen.fungus]).toEqual([[9], false]);
    }, 300_000);

    it.each([
        ['E', 2790, 4522],
        ['ABC', 2790, 4524],
        ['', 2791, 4530],
        ['ABJ', 2787, 4539],
    ])(
        'sinks it with %p over, by the same offsets',
        async (over, x, y) => {
            const seen = await sendsOff(over);
            expect(seen.carts).toEqual([[6, x, y]]);
            expect(seen.views.slice(-2)).toEqual([
                [6, 'move', x + 1, y + 4, 400, 1, 10],
                [6, 'look', x, y, 100, 1, 10],
            ]);
            expect([seen.resets, seen.said(SUNK), seen.fungus]).toEqual([[9], [9], false]);
        },
        300_000,
    );

    it('has it come back with B alone over, the fungus still in it', async () => {
        const seen = await sendsOff('B');
        expect([seen.carts, seen.said(BACK), seen.fungus]).toEqual([[], [11], true]);
        expect(seen.resets).toEqual([11]);
        expect(seen.boards.slice(0, 2)).toEqual([4, 5]);
    }, 300_000);
});
