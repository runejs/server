import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { ObjectUser } from './util/object-user';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * The members' lands' ways that stand in many places: Ardougne's staircases, the Tree Gnome Stronghold's and Miscellania's
 * spirals, and the doors of West Ardougne, Rellekka and the Barbarian Outpost. Every one the map has is used, each staircase
 * from every side it can be used from and back again.
 */
const SURFACE: Area = { west: 2360, east: 2700, south: 3260, north: 3910 };
const UNDERGROUND: Area = { west: 2880, east: 2900, south: 9815, north: 9835 };

describe("the members' lands' ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ObjectUser;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = ({ x, y, level }: LandscapeObject) => new Position(x, y, level);
    const seen = (id: number, where: Position) => scene.world.findObjectAtLocation(self(), id, where);
    const use = async (object: LandscapeObject, option: string, ticks: number) => {
        await user.use(object, option);
        await time.advance(ticks);
    };
    /** One of these the player swung, on the object's tile or by it. */
    const swungTo = (id: number, by: LandscapeObject): LandscapeObject | null => {
        for (let x = by.x - 1; x <= by.x + 1; x++) {
            for (let y = by.y - 1; y <= by.y + 1; y++) {
                const { object, cacheOriginal } = seen(id, new Position(x, y, by.level));
                if (object && !cacheOriginal) {
                    return object;
                }
            }
        }
        return null;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 79 });
        scene.placePlayer({ at: { x: 2662, y: 3305 } });
        ({ player, time } = await scene.begin());
        user = new ObjectUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ["Ardougne's staircases", [1736, 1737], 12],
        ["the gnomes' and Miscellania's spirals", [1742, 1743, 1744], 50],
    ] as [string, number[], number][])(
        'climbs %s, and back again from where each lands',
        async (_, ids, count) => {
            const stairs = placedIn(SURFACE, ids);
            expect(stairs).toHaveLength(count);
            expect(await thereAndBack(scene, player, time, stairs)).toEqual([]);
        },
        600_000,
    );

    it.each([
        ['open', { 2997: 2998, 4247: 4248, 4250: 4251, 1542: 1543, 1544: 1545, 2546: 2547, 2548: 2549 }, 51],
        ['close', { 4248: 4247, 4251: 4250 }, 3],
    ] as [string, Record<number, number>, number][])(
        'swings every door that can %s, and back again',
        async (option, swings, count) => {
            const doors = [SURFACE, UNDERGROUND].flatMap(area => placedIn(area, Object.keys(swings).map(Number)));
            expect(doors).toHaveLength(count);
            const wrong: string[] = [];
            for (const door of doors) {
                const name = `${door.objectId} at ${door.x},${door.y}`;
                self().teleport(at(door));
                await time.advance(1);
                await use(door, option, 3);
                const swung = swungTo(swings[door.objectId], door);
                if (!swung || seen(door.objectId, at(door)).object) {
                    wrong.push(`${name} does not ${option}`);
                    continue;
                }
                await use(swung, option === 'open' ? 'close' : 'open', 3);
                if (!seen(door.objectId, at(door)).object || swungTo(swings[door.objectId], door)) {
                    wrong.push(`${name} does not go back`);
                }
            }
            expect(wrong).toEqual([]);
        },
        300_000,
    );

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
