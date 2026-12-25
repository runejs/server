import { findObject } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Four ways in that said "Nothing interesting happens.": the Duel Arena's gate (Lost City 377), the Slayer Tower's doors,
 * the Tree Gnome Stronghold's gate and the loose railing of the Tree Gnome Village's maze, the last three as OSRS records
 * them (cap1044, cap1149, cap1441, cap1694). Each is gone through, and come back out of.
 */

type Tile = [number, number];

describe('four ways in', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [self().position.x, self().position.y];
    const there = (id: number, [x, y]: Tile) => !!scene.world.findObjectAtLocation(self(), id, new Position(x, y, 0)).object;

    const put = async ([x, y]: Tile) => {
        self().teleport(new Position(x, y, 0));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y) {
                break;
            }
        }
        await time.advance(2);
    };
    const click = async (id: number, option: string) => {
        const target = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id);
        if (!target) {
            throw new Error(`no object ${id} in view from ${at()}`);
        }
        await clickInView(player, time, target.ref, option);
    };
    const walk = async (to: Tile, ticks = 10) => {
        await player.walkTo(...to);
        await time.advance(ticks);
        expect(at()).toEqual(to);
    };
    /** The ticks from the click on: what the client saw, and the tick of the arrival beside the object. */
    const watch = async (ticks: number) => {
        const seen: Observation[][] = [];
        const shut: boolean[] = [];
        for (let i = 0; i < ticks; i++) {
            shut.push(there(190, [2459, 3383]));
            seen.push((await time.advance(1)).observations);
        }
        const all = (type: string, value: (o: Observation) => unknown) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, unknown]));
        return {
            shut,
            moves: all('self.moved', o => [(o.to as { x: number }).x, (o.to as { y: number }).y]) as [number, Tile][],
            messages: all('message.ReceiveChatboxMessage', o => o.message),
            animations: all('self.animation', o => o.id).filter(([, id]) => Number(id) > 0),
        };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        scene.placePlayer({ at: { x: 3308, y: 3234 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("opens the Duel Arena's gate, in and out, and shuts it", async () => {
        await put([3308, 3234]);
        await click(3197, 'Open');
        await time.advance(6);
        expect([there(3197, [3312, 3234]), there(3198, [3312, 3235])]).toEqual([false, false]);
        await walk([3315, 3234]);
        await walk([3309, 3234]);
        await click(4139, 'Close');
        await time.advance(6);
        expect([there(3197, [3312, 3234]), there(3198, [3312, 3235])]).toEqual([true, true]);
    });

    describe("the Slayer Tower's doors", () => {
        const statues = () => [5116, 5117].map(id => there(id, [3426, 3534]) && there(id, [3430, 3534]));
        const leaves = () => [
            there(4487, [3428, 3535]) && there(4490, [3429, 3535]),
            there(4491, [3428, 3536]) && there(4492, [3429, 3536]),
        ];
        const swing = async (id: number, option: string) => {
            const play = jest.spyOn(self().outgoingPackets, 'playSound');
            await click(id, option);
            await time.advance(6);
            const sounds = play.mock.calls.map(([sound]) => sound);
            play.mockRestore();
            return sounds;
        };

        it('open inwards as recorded, the statues opening their wings, and let a player in and out', async () => {
            await put([3428, 3531]);
            expect([leaves(), statues()]).toEqual([
                [true, false],
                [true, false],
            ]);
            expect((await swing(4487, 'Open')).sort()).toEqual([2717, 2717, 46]);
            expect([leaves(), statues()]).toEqual([
                [false, true],
                [false, true],
            ]);
            await walk([3428, 3539]);
            await walk([3428, 3531]);
        });

        it('open from the arch over them too', async () => {
            await put([3428, 3534]);
            await swing(4491, 'Close');
            // By hand: the cache gives this nameless rim about the leaf an Open, but the mouse found it nowhere, from six headings.
            // Whether any player could click it is not known; the leaf in it, clicked above, does the same.
            const at = new Position(3429, 3535, 0);
            const { object, cacheOriginal } = scene.world.findObjectAtLocation(self(), 4489, at);
            await self().actionPipeline.call('object_interaction', self(), object, findObject(4489), at, 'open', cacheOriginal);
            await time.advance(6);
            expect([leaves(), statues()]).toEqual([
                [false, true],
                [false, true],
            ]);
        });

        it('shut again, and the statues with them', async () => {
            await walk([3428, 3534]);
            expect((await swing(4491, 'Close')).sort()).toEqual([2718, 2718, 45]);
            expect([leaves(), statues()]).toEqual([
                [true, false],
                [true, false],
            ]);
        });
    });

    it.each([
        ['in', [2464, 3378], [2461, 3382], [2461, 3385], 1],
        ['out', [2459, 3389], [2461, 3385], [2461, 3382], -1],
    ] as [string, Tile, Tile, Tile, number][])(
        "goes %s by the Tree Gnome Stronghold's gate as recorded: open two ticks after reaching its middle, shut four later",
        async (_, from, start, end, way) => {
            await put(from);
            await click(190, 'Open');
            const { moves, shut } = await watch(24);
            const reached = moves.find(([, to]) => `${to}` === `${start}`)![0];
            // The world opens it at the end of one tick, and the client has it on the next
            const opened = shut.indexOf(false);
            expect(opened - reached).toBe(2);
            expect(moves.filter(([i]) => i > reached).map(([i, to]) => [i - opened, to])).toEqual([
                [1, [2461, start[1] + way]],
                [2, [2461, start[1] + 2 * way]],
                [3, end],
            ]);
            expect(shut.indexOf(true, opened) - opened).toBe(4);
            expect(at()).toEqual(end);
            for (const [id, tile] of [
                [191, [2459, 3383]],
                [192, [2462, 3383]],
                [83, [2461, 3383]],
                [83, [2461, 3384]],
            ] as [number, Tile][]) {
                expect(there(id, tile)).toBe(false);
            }
        },
    );

    it.each([
        ['out of', [2518, 3163], [2515, 3161], [2515, 3160]],
        ['into', [2517, 3158], [2515, 3160], [2515, 3161]],
    ] as [string, Tile, Tile, Tile][])(
        'squeezes %s the gnome maze by its loose railing as recorded, three ticks after arriving',
        async (_, from, start, end) => {
            await put(from);
            await click(2186, 'Squeeze-through');
            const { moves, messages, animations } = await watch(16);
            const through = moves.findIndex(([, to]) => `${to}` === `${end}`);
            const squeezed = moves[through][0];
            expect(moves[through - 1][1]).toEqual(start);
            expect(messages).toEqual([[squeezed, 'You squeeze through the loose railing.']]);
            expect(animations).toEqual([[squeezed, 3844]]);
            // Beside it, or on the tile already: three ticks from there, the last step along to it on the second
            const arrived = moves.filter(([i]) => i <= squeezed - 3).at(-1)![0];
            expect(squeezed - arrived).toBe(3);
            expect(at()).toEqual(end);
        },
    );
});
