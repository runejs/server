import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { ObjectUser } from './util/object-user';

/**
 * The gates into the members' lands open and shut on a members' world, as Lost City 377 has them (doubledoors.rs2's
 * membergatel and membergater, paterdomus_members_gate.rs2): Taverley's, wrought iron, with the sound OSRS records
 * (469 t1485, t1489), and the fence gate on the road from Varrock to the Salve. A player walks through each and back.
 */

interface Gate {
    name: string;
    /** The shut leaves as the map has them, and the leaves they open to. */
    shut: [id: number, x: number, y: number][];
    open: number[];
    near: [number, number];
    beyond: [number, number];
    sounds: { open: number; close: number };
}

const GATES: Gate[] = [
    {
        name: "Taverley's",
        shut: [
            [1596, 2935, 3451],
            [1597, 2935, 3450],
        ],
        open: [1560, 1561],
        near: [2938, 3450],
        beyond: [2932, 3450],
        sounds: { open: 71, close: 68 },
    },
    {
        name: 'the one east of Varrock',
        shut: [
            [1598, 3320, 3467],
            [1599, 3320, 3468],
        ],
        open: [1552, 1556],
        near: [3317, 3468],
        beyond: [3323, 3468],
        sounds: { open: 67, close: 66 },
    },
];

describe("the members' gates", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ObjectUser;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        scene.placePlayer({ at: { x: 2938, y: 3450 } });
        ({ player, time } = await scene.begin());
        user = new ObjectUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    describe.each(GATES)('$name', gate => {
        const leaves = async () =>
            (await player.look(10)).entities
                .filter(e => e.type === 'object' && [...gate.open, ...gate.shut.map(([id]) => id)].includes(e.id ?? -1))
                .map(e => e.id)
                .sort();
        /** Clicks a leaf; the sounds the client is sent. */
        const click = async (id: number, option: string) => {
            const leaf = (await player.look(10)).entities.find(e => e.type === 'object' && e.id === id)!;
            const play = jest.spyOn(self().outgoingPackets, 'playSound');
            await clickInView(player, time, leaf.ref, option);
            await time.advance(8);
            const sounds = play.mock.calls.map(([sound]) => sound);
            play.mockRestore();
            return sounds;
        };
        const walk = async ([x, y]: [number, number]) => {
            await player.walkTo(x, y);
            await time.advance(10);
        };

        it('is shut to a player walking up to it', async () => {
            self().teleport(new Position(gate.near[0], gate.near[1], 0));
            await time.advance(8);
            expect(await leaves()).toEqual(gate.shut.map(([id]) => id).sort());
            const [, x, y] = gate.shut[0];
            // Neither way over the edge the gate stands on
            const steps = [-1, 1].map(dx => self().pathfinding.canStep(new Position(x, y, 0), new Position(x + dx, y, 0)));
            expect(steps).toContain(false);
        });

        it('opens, both leaves, with one sound, and lets the player through', async () => {
            expect(await click(gate.shut[1][0], 'Open')).toEqual([gate.sounds.open]);
            expect(await leaves()).toEqual(gate.open);
            await walk(gate.beyond);
            expect(at()).toEqual(gate.beyond);
        });

        it('shuts again as the gate it was', async () => {
            expect(await click(gate.open[0], 'Close')).toEqual([gate.sounds.close]);
            expect(await leaves()).toEqual(gate.shut.map(([id]) => id).sort());
            for (const [id, x, y] of gate.shut) {
                expect(scene.world.findObjectAtLocation(self(), id, new Position(x, y, 0)).object).toBeTruthy();
            }
        });

        it('opens from the far side too, and lets the player back', async () => {
            await click(gate.shut[0][0], 'Open');
            await walk(gate.near);
            expect(at()).toEqual(gate.near);
            // Shut behind them, as the map has it, for the check of every gate below
            await click(gate.open[0], 'Close');
            expect(await leaves()).toEqual(gate.shut.map(([id]) => id).sort());
        });
    });

    /** Every gate of either kind in the 435 map: its left leaf, and the way along the wall to its right one. */
    describe.each([
        ['on Brimhaven’s side of Karamja', 1596, [2816, 3182], [2816, 3183], 'x'],
        ['south of Taverley', 1596, [2934, 3320], [2933, 3320], 'y'],
        ['of Taverley', 1596, [2935, 3451], [2935, 3450], 'x'],
        ['in the Wilderness at 2948,3904', 1596, [2948, 3904], [2947, 3904], 'y'],
        ['in the Wilderness at 3008,3849', 1596, [3008, 3849], [3008, 3850], 'x'],
        ['in the Wilderness at 3071,3857', 1596, [3071, 3857], [3071, 3856], 'x'],
        ['in Edgeville Dungeon', 1596, [3131, 9917], [3132, 9917], 'y'],
        ['in the Wilderness at 3202,3856', 1596, [3202, 3856], [3201, 3856], 'y'],
        ['in the Wilderness at 3225,3904', 1596, [3225, 3904], [3224, 3904], 'y'],
        ['south-east of Varrock', 1596, [3312, 3331], [3312, 3332], 'x'],
        ['in the Wilderness at 3337,3896', 1596, [3337, 3896], [3336, 3896], 'y'],
        ['on the road to the Salve', 1598, [3320, 3467], [3320, 3468], 'x'],
    ] as [string, number, [number, number], [number, number], 'x' | 'y'][])('the gate %s', (_, id, left, right, across) => {
        const there = (objectId: number, [x, y]: [number, number]) =>
            scene.world.findObjectAtLocation(self(), objectId, new Position(x, y, 0));
        /** Whether a step from each leaf's tile over the edge it stands on is open, for the two ways across. */
        const passable = () =>
            [left, right].every(([x, y]) =>
                [-1, 1].every(d =>
                    self().pathfinding.canStep(
                        new Position(x, y, 0),
                        new Position(x + (across === 'x' ? d : 0), y + (across === 'y' ? d : 0), 0),
                    ),
                ),
            );
        const use = async (objectId: number, at: [number, number], option: string) => {
            await user.use(there(objectId, at).object!, option);
            await time.advance(4);
        };
        const shut = () => !!there(id, left).object && !!there(id + 1, right).object;
        const openLeaves = () => {
            const found: [number, [number, number]][] = [];
            for (let x = left[0] - 2; x <= left[0] + 2; x++) {
                for (let y = left[1] - 2; y <= left[1] + 2; y++) {
                    for (const leaf of id === 1596 ? [1560, 1561] : [1552, 1556]) {
                        if (scene.world.findObjectAtLocation(self(), leaf, new Position(x, y, 0)).object) {
                            found.push([leaf, [x, y]]);
                        }
                    }
                }
            }
            return found;
        };

        it('opens from either leaf, and shuts as itself', async () => {
            for (const [leaf, at] of [
                [id, left],
                [id + 1, right],
            ] as [number, [number, number]][]) {
                self().teleport(new Position(left[0], left[1], 0));
                await time.advance(3);
                expect([shut(), passable()]).toEqual([true, false]);
                await use(leaf, at, 'open');
                expect(passable()).toBe(true);
                const open = openLeaves();
                expect(open.map(([objectId]) => objectId).sort()).toEqual(id === 1596 ? [1560, 1561] : [1552, 1556]);
                await use(...open[0], 'close');
                expect([shut(), passable(), openLeaves()]).toEqual([true, false, []]);
            }
        });
    });

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
