import * as config from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * The ways to the lighthouse, each clicked in the client: the basalt rocks from the Barbarian Outpost's shore all the way there
 * and back, the broken bridge and the doorway by the tick as OSRS records them, and the staircase.
 */
type Tile = [x: number, y: number];
const LIGHTHOUSE: Area = { west: 2500, east: 2515, south: 3630, north: 3650 };

describe('the ways to the lighthouse', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = (): Tile => [self().position.x, self().position.y];
    const put = async (to: Tile, level = 0) => {
        self().teleport(new Position(to[0], to[1], level));
        await time.advance(4);
    };
    /** Clicks it, and gives what the player saw by the tick, counted from the last tick they stood on `near`. */
    const click = async (id: number, option: string, near?: Tile, ticks = 14) => {
        const target = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id);
        if (!target) {
            throw new Error(`no ${id} in view from ${where()}`);
        }
        await clickInView(player, time, target.ref, option);
        const seen: Observation[][] = [];
        for (let i = 0; i < ticks; i++) {
            seen.push((await time.advance(1)).observations);
        }
        const all = <T>(type: string, value: (o: Observation) => T) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, T]));
        const moves = all('self.moved', o => [(o.to as { x: number }).x, (o.to as { y: number }).y] as Tile);
        const arrived = near ? moves.find(([, to]) => to[0] === near[0] && to[1] === near[1])![0] : 0;
        const since = <T>(events: [number, T][]) => events.filter(([i]) => i > arrived).map(([i, what]) => [i - arrived, what]);
        return {
            moves: since(moves),
            sounds: since(all('message.PlaySound', o => o.soundId)),
            animations: since(all('self.animation', o => o.id)).filter(([, id]) => Number(id) > 0),
        };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83 });
        scene.placePlayer({ at: { x: 2522, y: 3593 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('goes by the basalt rocks from the shore to the lighthouse, and back', async () => {
        const there: [number, Tile][] = [
            [4551, [2522, 3597]],
            [4553, [2522, 3602]],
            [4555, [2516, 3611]],
            [4557, [2514, 3615]],
            [4559, [2514, 3619]],
        ];
        const back: [number, Tile][] = [
            [4558, [2514, 3617]],
            [4556, [2514, 3613]],
            [4554, [2518, 3611]],
            [4552, [2522, 3600]],
            [4550, [2522, 3595]],
        ];
        for (const [rock, lands] of [...there, ...back]) {
            const { sounds, animations } = await click(rock, 'Jump-across', undefined, 24);
            expect(where()).toEqual(lands);
            expect(animations.map(([, id]) => id)).toEqual([769]);
            expect(sounds.map(([, id]) => id)).toEqual([2461]);
        }
        // Ashore at either end, on foot
        await player.walkTo(2522, 3592);
        await time.advance(6);
        expect(where()).toEqual([2522, 3592]);
        await put([2514, 3619]);
        // A winding way of some thirty steps up to the doorstep
        await player.walkTo(2509, 3634);
        await time.advance(45);
        expect(where()).toEqual([2509, 3634]);
    }, 120_000);

    it('edges along the broken bridge westward as recorded, and back east', async () => {
        await put([2602, 3609]);
        const before = self().skills.agility.exp;
        const west = await click(4616, 'Cross', [2599, 3608], 18);
        expect(self().skills.agility.exp - before).toBeCloseTo(0.5);
        expect(west.moves).toEqual([
            [2, [2598, 3608]],
            [5, [2597, 3608]],
            [7, [2596, 3608]],
        ]);
        expect(west.sounds).toEqual([[5, 2451]]);
        expect(west.animations).toEqual([[9, 758]]);
        await player.walkTo(2594, 3608);
        await time.advance(5);
        await click(4615, 'Cross', undefined, 18);
        expect(where()).toEqual([2598, 3608]);
    });

    it('steps through the doorway two ticks after getting there, as recorded, and out again', async () => {
        await put([2511, 3632]);
        const { moves, sounds } = await click(4577, 'Walk-through', [2509, 3635], 10);
        expect(moves).toEqual([[2, [2509, 3636]]]);
        expect(sounds).toEqual([[2, 62]]);
        await click(4577, 'Walk-through', undefined, 8);
        expect(where()).toEqual([2509, 3635]);
        expect(scene.world.findObjectAtLocation(self(), 4577, new Position(2509, 3636, 0)).cacheOriginal).toBe(true);
    });

    it('keeps the doorway and the bridge for those who have done Horror from the Deep once it is on the server, and lets them out', async () => {
        const find = jest
            .spyOn(config, 'findQuest')
            .mockImplementation(key => (key === 'rs:horror_from_the_deep' ? ({ id: key } as never) : null));
        try {
            await put([2509, 3635]);
            await click(4577, 'Walk-through', undefined, 8);
            expect(where()).toEqual([2509, 3635]);
            await put([2509, 3636]);
            await click(4577, 'Walk-through', undefined, 8);
            expect(where()).toEqual([2509, 3635]);
            const before = self().skills.agility.exp;
            await put([2602, 3609]);
            await click(4616, 'Cross', undefined, 18);
            expect(where()[0]).toBeGreaterThanOrEqual(2599);
            await put([2594, 3608]);
            await click(4615, 'Cross', undefined, 18);
            expect(where()[0]).toBeLessThanOrEqual(2596);
            expect(self().skills.agility.exp).toBe(before);
            const refusals = (await player.look(1)).chat.filter(line => line.text === 'Nothing interesting happens.');
            expect(refusals.length).toBeGreaterThanOrEqual(3);
        } finally {
            find.mockRestore();
        }
    });

    it('climbs its staircase, and back again from where each lands', async () => {
        const stairs = placedIn(LIGHTHOUSE, [4568, 4569, 4570]);
        expect(stairs).toHaveLength(3);
        expect(await thereAndBack(scene, player, time, stairs)).toEqual([]);
    }, 200_000);
});
