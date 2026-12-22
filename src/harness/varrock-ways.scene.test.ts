import { findObject } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * Varrock's and the Barbarian Village's ways. Their ladders and cellar stairs stand all over the world: every one on the map
 * is climbed from each side it can be used from, and back again. The doors and curtains swing both ways, and the east gate
 * and the bank's cellar go by the tick, as OSRS records them (cap1757, cap1723, cap102).
 */
const SURFACE: Area = { west: 2496, east: 3400, south: 2944, north: 3967 };
const UNDERGROUND: Area = { west: 2560, east: 3200, south: 9472, north: 10330 };
/** An upper floor of its own, off the surface. */
const OFF_SURFACE: Area = { west: 2752, east: 2815, south: 4672, north: 4735 };
const TOWN: Area = { west: 3072, east: 3264, south: 3376, north: 3500 };

describe("Varrock's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = ({ x, y, level }: { x: number; y: number; level: number }) => new Position(x, y, level);
    const use = async (object: LandscapeObject, option: string, ticks: number) => {
        const { cacheOriginal } = scene.world.findObjectAtLocation(self(), object.objectId, at(object));
        const config = findObject(object.objectId);
        await self().actionPipeline.call('object_interaction', self(), object, config, at(object), option, cacheOriginal);
        await time.advance(ticks);
    };
    /** The object the player sees there or by it that the map does not have. */
    const swungTo = (id: number, by: LandscapeObject): LandscapeObject | null => {
        for (let x = by.x - 1; x <= by.x + 1; x++) {
            for (let y = by.y - 1; y <= by.y + 1; y++) {
                const { object, cacheOriginal } = scene.world.findObjectAtLocation(self(), id, new Position(x, y, by.level));
                if (object && !cacheOriginal) {
                    return object;
                }
            }
        }
        return null;
    };
    /** Clicks from `from`, and gives the player's moves and sounds by the tick, counted from the tick they get there. */
    const timed = async (from: [number, number], id: number, option: string, there: [number, number], ticks: number) => {
        self().teleport(new Position(from[0], from[1], 0));
        await time.advance(4);
        const object = (await player.look(10)).entities.find(e => e.type === 'object' && e.id === id)!;
        await clickInView(player, time, object.ref, option);
        const seen: Observation[][] = [];
        for (let i = 0; i < ticks; i++) {
            seen.push((await time.advance(1)).observations);
        }
        const all = <T>(type: string, value: (o: Observation) => T) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, T]));
        const moves = all('self.moved', o => [(o.to as { x: number }).x, (o.to as { y: number }).y]);
        const arrived = moves.find(([, to]) => to[0] === there[0] && to[1] === there[1])![0];
        return {
            moves: moves.filter(([tick]) => tick > arrived).map(([tick, to]) => [tick - arrived, ...to]),
            sounds: all('message.PlaySound', o => o.soundId as number).map(([tick, id]) => [tick - arrived, id]),
        };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 76 });
        scene.placePlayer({ at: { x: 3253, y: 3421 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['the ladders', [1749, 1750], [SURFACE, OFF_SURFACE], 44],
        ['the stairs down to the cellars and dungeons', [1733], [SURFACE], 6],
        ['the stairs up from them', [1734, 16173], [UNDERGROUND], 6],
        ["the Dwarven Mine's trapdoor", [11867], [SURFACE], 1],
    ] as [string, number[], Area[], number][])(
        'climbs %s, all over the world, and back again from where each lands',
        async (_, ids, areas, count) => {
            const objects = areas.flatMap(area => placedIn(area, ids));
            expect(objects).toHaveLength(count);
            expect(await thereAndBack(scene, time, objects)).toEqual([]);
        },
        600_000,
    );

    it.each([
        ["the huts' and the longhall's doors", { 11616: 11617, 11620: 11624, 11621: 11625 }, 'open', 4],
        ["the palace's large door and the hut's, which the map has open", { 1514: 1513, 11617: 11616 }, 'close', 2],
        ["Varrock's curtain", { 1528: 1529 }, 'open', 1],
    ] as [string, Record<number, number>, string, number][])('swings %s, and back again', async (_, swings, option, count) => {
        const objects = placedIn(TOWN, Object.keys(swings).map(Number));
        expect(objects).toHaveLength(count);
        const wrong: string[] = [];
        for (const object of objects) {
            const name = `${object.objectId} at ${object.x},${object.y}`;
            self().teleport(at(object));
            await time.advance(1);
            await use(object, option, 3);
            const swung = swungTo(swings[object.objectId], object);
            if (!swung || scene.world.findObjectAtLocation(self(), object.objectId, at(object)).object) {
                wrong.push(`${name} does not ${option}`);
                continue;
            }
            await use(swung, option === 'open' ? 'close' : 'open', 3);
            if (!scene.world.findObjectAtLocation(self(), object.objectId, at(object)).object || swungTo(swings[object.objectId], object)) {
                wrong.push(`${name} does not go back`);
            }
        }
        expect(wrong).toEqual([]);
    });

    it('draws a curtain back by itself after 200 ticks', async () => {
        const [curtain] = placedIn(TOWN, [1528]);
        self().teleport(at(curtain));
        await time.advance(1);
        await use(curtain, 'open', 190);
        expect(swungTo(1529, curtain)).not.toBeNull();
        await time.advance(15);
        expect(swungTo(1529, curtain)).toBeNull();
        expect(scene.world.findObjectAtLocation(self(), 1528, at(curtain)).cacheOriginal).toBe(true);
    }, 60_000);

    it('goes out through the east gate the tick after getting there', async () => {
        expect(await timed([3258, 3405], 2050, 'Open', [3263, 3405], 12)).toEqual({ moves: [[1, 3264, 3405]], sounds: [[1, 67]] });
    });

    it('comes in through it, and finds it shut again', async () => {
        const { moves, sounds } = await timed([3270, 3405], 2050, 'Open', [3264, 3405], 12);
        expect(moves).toEqual([[1, 3263, 3405]]);
        expect(sounds).toEqual([[1, 67]]);
        for (const [id, y] of [
            [2050, 3405],
            [2051, 3406],
        ]) {
            expect(scene.world.findObjectAtLocation(self(), id, new Position(3264, y, 0)).cacheOriginal).toBe(true);
        }
    });

    it("goes down to the bank's cellar three ticks after getting there, on the row it came by", async () => {
        // From inside the bank's back door, which stands shut
        expect((await timed([3184, 3434], 1733, 'Climb-down', [3186, 3434], 12)).moves).toEqual([[3, 3190, 9834]]);
    });
});
