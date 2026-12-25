import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { WorldInstance } from '@engine/world/instances';
import { ComposedMap, LEVELS, type MapPiece } from '@engine/world/map/composed-map';
import { landingAround } from '@engine/world/map/landing';
import { hasLineOfWalk, standable } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An instance with a map of its own, put together from turned rooms of the player-owned house: the client draws every object where the server has it, the
 * walls hold, two of them at once do not meet, and who leaves or logs out comes out where they should.
 */
describe('a composed map', () => {
    const AT = { x: 6400, y: 6400 };
    const OUTSIDE = new Position(2954, 3224, 0);
    const PARLOUR = { x: 1856, y: 5112, level: 0 };
    const KITCHEN = { x: 1872, y: 5112, level: 0 };
    const GRASS = { x: 1864, y: 5056, level: 0 };
    /** The south-west tile of the pieces in the middle: a parlour each way round, and a kitchen. */
    const ROOMS: [x: number, y: number, piece: MapPiece][] = [
        [6, 6, { from: PARLOUR, turn: 0 }],
        [7, 6, { from: PARLOUR, turn: 1 }],
        [6, 7, { from: PARLOUR, turn: 2 }],
        [7, 7, { from: PARLOUR, turn: 3 }],
        [5, 6, { from: KITCHEN, turn: 1 }],
        [5, 7, { from: KITCHEN, turn: 3 }],
    ];
    const MIDDLE = new Position(AT.x + 6 * 8 + 4, AT.y + 6 * 8 + 1, 0);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const compose = (rooms: typeof ROOMS): ComposedMap => {
        const pieces: (MapPiece | null)[][][] = Array.from({ length: LEVELS }, (_, level) =>
            Array.from({ length: 13 }, () => Array.from({ length: 13 }, () => (level === 0 ? { from: GRASS, turn: 0 } : null))),
        );
        rooms.forEach(([x, y, piece]) => (pieces[0][x][y] = piece));
        return new ComposedMap(AT, pieces);
    };
    const enter = (who: Player, name: string, rooms = ROOMS): WorldInstance => {
        const instance = new WorldInstance(name);
        instance.composeMap(compose(rooms));
        openArena(who, { around: MIDDLE, instance, returnTo: OUTSIDE });
        return instance;
    };
    const seen = async (within: number): Promise<string[]> =>
        (await player.look(within)).entities.filter(({ type }) => type === 'object').map(({ id, at }) => `${id}@${at.x},${at.y}`);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is drawn by the client as the server has it, every way round', async () => {
        const { map } = enter(self(), 'one');
        await time.advance(4);
        const drawn = await seen(11);
        expect(drawn.length).toBeGreaterThan(40);
        const has = new Set(map!.allObjects.map(({ objectId, x, y }) => `${objectId}@${x},${y}`));
        expect(drawn.filter(object => !has.has(object))).toEqual([]);
        // And the other way: what can be built on in these rooms is there to be clicked
        const near = map!.allObjects.filter(
            ({ objectId, x, y }) => objectId >= 15398 && objectId <= 15419 && Math.max(Math.abs(x - MIDDLE.x), Math.abs(y - MIDDLE.y)) <= 8,
        );
        expect(near.length).toBeGreaterThan(30);
        expect(near.map(({ objectId, x, y }) => `${objectId}@${x},${y}`).filter(object => !drawn.includes(object))).toEqual([]);
    });

    it('has a click find the turned object, and leaves the map it came from alone', () => {
        const { map } = self().instance;
        for (const { objectId, x, y, level, orientation } of map!.allObjects.filter(({ objectId }) => objectId === 15410)) {
            const { object, cacheOriginal } = scene.world.findObjectAtLocation(self(), objectId, new Position(x, y, level));
            expect([object?.orientation, cacheOriginal]).toEqual([orientation, true]);
        }
        const source = scene.world.chunkManager.getChunkForWorldPosition(new Position(1858, 5116, 0));
        expect(source.getFilestoreLandscapeObject(15410, new Position(1858, 5116, 0))).toMatchObject({ x: 1858, y: 5116 });
    });

    it('has walls: who walks out of a room goes by its doorway, on the client as on the server', async () => {
        const [west, south] = [AT.x + 6 * 8, AT.y + 6 * 8];
        const doorways = [3, 4];
        // No hotspot stands in the doorway, as in a house nobody is building in
        const { map } = self().instance;
        map!.allObjects
            .filter(({ objectId, y }) => [15313, 15314].includes(objectId) && y === south)
            .forEach(door => self().instance.hideGameObject(door));
        self().teleport(MIDDLE.copy(), true, true);
        await time.advance(3);
        await player.walkTo(west + 1, south - 1);
        const trail: { x: number; y: number }[] = [];
        for (let tick = 0; tick < 14; tick++) {
            await time.advance(1);
            trail.push({ x: self().position.x, y: self().position.y });
        }
        expect(trail.at(-1)).toEqual({ x: west + 1, y: south - 1 });
        const lastInside = trail.filter(({ y }) => y >= south).at(-1)!;
        expect(doorways).toContain(lastInside.x - west);
        // The window beside the doorway shuts its side of the tile, and the doorway does not
        const SOUTH_SHUT = 0x20;
        const flags = (x: number): number => self().pathfinding.tileFlags(west + x, south, 0) & SOUTH_SHUT;
        expect([flags(2), flags(3), flags(4)]).toEqual([SOUTH_SHUT, 0, 0]);
    });

    it('has ground to land and to walk on, and none where it has no piece: the world, which has nothing there, shuts nothing', () => {
        const { instance } = self();
        const ways = (from: Position, to: Position) => [
            canStandAt(instance, to) && standable(to, instance),
            hasLineOfWalk(from, to, instance),
        ];
        const ground = [...Array(8 * 8).keys()].map(i => new Position(AT.x + 6 * 8 + (i % 8), AT.y + 6 * 8 + (i >> 3), 0));
        expect(ground.filter(tile => scene.world.chunkManager.getTile(tile).blocked)).toEqual([]);
        const beside = new Position(MIDDLE.x - 1, MIDDLE.y, 0);
        expect(ways(MIDDLE, beside)).toEqual([true, true]);
        const landings = new Set([...Array(40)].map(() => landingAround(MIDDLE, 2, instance)).map(({ x, y }) => `${x},${y}`));
        expect(landings.size).toBeGreaterThan(3);
        // Out by the doorway, and not by the window beside it
        const [west, south] = [AT.x + 6 * 8, AT.y + 6 * 8];
        const outBy = (x: number) => hasLineOfWalk(new Position(west + x, south, 0), new Position(west + x, south - 1, 0), instance);
        expect([outBy(2), outBy(3)]).toEqual([false, true]);
        // No piece upstairs
        const upstairs = new Position(MIDDLE.x, MIDDLE.y, 1);
        expect(ways(upstairs, new Position(MIDDLE.x - 1, MIDDLE.y, 1))).toEqual([false, false]);
    });

    it('stands nowhere the world has something', () => {
        const pieces = [[[{ from: PARLOUR, turn: 0 }]]];
        const overLumbridge = new ComposedMap({ x: 3216, y: 3216 }, pieces);
        expect(() => new WorldInstance('over').composeMap(overLumbridge)).toThrow(/3216,3216/);
    });

    it('keeps two such maps apart, though they stand on the same tiles', async () => {
        const mine = self().instance;
        const other = new WorldInstance('two');
        other.composeMap(compose([[6, 6, { from: KITCHEN, turn: 0 }]]));
        const at = new Position(AT.x + 6 * 8, AT.y + 6 * 8, 0);
        expect(mine.map!.pieceAt(at)?.from).toEqual(PARLOUR);
        expect(other.map!.pieceAt(at)?.from).toEqual(KITCHEN);
        const lying = other.spawnWorldItem({ itemId: 995, amount: 1 }, MIDDLE.copy());
        await time.advance(2);
        expect((await player.look(5)).groundItems.map(({ id }) => id)).not.toContain(995);
        other.despawnWorldItem(lying);
    });

    it('is another at once when it is composed anew, and what lies on the ground stays', async () => {
        const { instance } = self();
        self().teleport(MIDDLE.copy(), true, true);
        instance.spawnWorldItem({ itemId: 995, amount: 5 }, MIDDLE.copy());
        await time.advance(3);
        instance.composeMap(compose([[6, 6, { from: PARLOUR, turn: 0 }]]));
        await time.advance(4);
        const kitchens = (await seen(12)).filter(object => /^1539[89]@|^1540[0-5]@/.test(object));
        expect(kitchens).toEqual([]);
        expect((await player.look(5)).groundItems.map(({ id }) => id)).toContain(995);
    });

    it('lets a teleport out, and has whoever logs out in it stand outside', async () => {
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        expect(self().arena).toBeNull();
        expect(self().instance).toBe(scene.world.globalInstance);
        expect((await player.look(4)).self.position).toMatchObject({ x: 3222, y: 3218 });

        enter(self(), 'three');
        await time.advance(3);
        await scene.relog(time);
        await time.advance(3);
        expect([self().position.x, self().position.y]).toEqual([OUTSIDE.x, OUTSIDE.y]);
    });
});
