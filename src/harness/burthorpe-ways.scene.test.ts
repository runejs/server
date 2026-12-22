import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * Burthorpe's ways, each clicked in the client: the castle's stairs and the games room's, the Rogues' Den and the hermit's cave by
 * the tick as OSRS records them, and Tenzing's gate and stile; and back again from every one.
 */
type Tile = [x: number, y: number];
const CASTLE: Area = { west: 2890, east: 2908, south: 3555, north: 3572 };
const GAMES_ROOM: Area = { west: 2192, east: 2223, south: 4930, north: 4975 };

describe("Burthorpe's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = () => [self().position.x, self().position.y, self().position.level];
    const put = async ([x, y]: Tile, level = 0) => {
        self().teleport(new Position(x, y, level));
        await time.advance(4);
    };
    const click = async (id: number, option: string) => {
        const way = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id);
        expect([id, !!way]).toEqual([id, true]);
        await clickInView(player, time, way!.ref, option);
    };
    /** Clicks it, and says how many ticks after getting there the player was gone through it. */
    const waitsAt = async (id: number, option: string): Promise<number> => {
        await click(id, option);
        const seen = [where()];
        for (let tick = 0; tick < 25; tick++) {
            await time.advance(1);
            const now = where();
            const last = seen[seen.length - 1];
            if (now[2] !== last[2] || Math.abs(now[0] - last[0]) > 2 || Math.abs(now[1] - last[1]) > 2) {
                return seen.length - seen.findIndex(tile => String(tile) === String(last));
            }
            seen.push(now);
        }
        throw new Error(`${id} led nowhere from ${where()}`);
    };
    const walk = async ([x, y]: Tile, ticks = 12) => {
        await player.walkTo(x, y);
        await time.advance(ticks);
        expect(where().slice(0, 2)).toEqual([x, y]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101 });
        scene.placePlayer({ at: { x: 2897, y: 3562 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("climbs the castle's stairs and the games room's, and back again from where each lands", async () => {
        const stairs = [...placedIn(CASTLE, [4624, 4625, 4626]), ...placedIn(GAMES_ROOM, [4620, 4622, 4627])];
        expect(stairs).toHaveLength(8);
        expect(await thereAndBack(scene, time, stairs)).toEqual([]);
    }, 200_000);

    it('climbs them on the ticks recorded', async () => {
        await put([2897, 3562]);
        expect(await waitsAt(4626, 'Climb-up')).toBe(2);
        expect(where()).toEqual([2897, 3569, 1]);
        await put([2899, 3562]);
        expect(await waitsAt(4624, 'Climb-down')).toBe(1);
        const [x, y, level] = where();
        expect([x >= 2205 && x <= 2207, y === 4933 || y === 4934, level]).toEqual([true, true, 1]);
    });

    it("goes down to the Rogues' Den a tick after getting there, through its door, and out again", async () => {
        await put([2909, 3538]);
        expect(await waitsAt(7257, 'Enter')).toBe(1);
        expect(where()).toEqual([3061, 4985, 1]);
        await click(7259, 'Open');
        await time.advance(3);
        expect(scene.world.findObjectAtLocation(self(), 7260, new Position(3061, 4983, 1)).object).toBeTruthy();
        await walk([3057, 4981]);
        await walk([3061, 4984]);
        await waitsAt(7258, 'Enter');
        expect(where()).toEqual([2906, 3537, 0]);
    });

    it("goes into the hermit's cave two ticks after getting there, and out again", async () => {
        await put([2862, 3577]);
        expect(await waitsAt(3735, 'Enter')).toBe(2);
        expect(where()).toEqual([2269, 4752, 0]);
        await walk([2269, 4756]);
        expect(await waitsAt(3736, 'Exit')).toBe(2);
        expect(where()).toEqual([2858, 3577, 0]);
    });

    it("goes in by Tenzing's gate, its leaves swung as recorded, and out", async () => {
        await put([2828, 3556]);
        await click(3725, 'Open');
        await time.advance(6);
        const stands = (id: number, x: number) => scene.world.findObjectAtLocation(self(), id, new Position(x, 3555, 0)).object;
        expect([!!stands(3727, 2825), !!stands(3728, 2826)]).toEqual([true, true]);
        await walk([2823, 3554]);
        await walk([2828, 3556]);
    });

    it("climbs over the stile to Tenzing's garden, and back", async () => {
        await put([2817, 3566]);
        await click(3730, 'Climb-over');
        await time.advance(14);
        expect(where()).toEqual([2817, 3561, 0]);
        await click(3730, 'Climb-over');
        await time.advance(14);
        expect(where()).toEqual([2817, 3564, 0]);
    });
});
