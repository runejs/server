import { findObject } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * The free towns' ways beyond Falador, Port Sarim and Varrock: the Wizards' Tower's and Draynor's stairs, Lumbridge Castle's
 * and Draynor's trapdoors, each climbed from every side it can be used from and back again, and the double doors of Al
 * Kharid's palace, the Dark Knights' Fortress and the Goblin Village.
 */
const TOWNS: Area = { west: 2940, east: 3310, south: 3136, north: 3650 };

describe("The free towns' ways", () => {
    let scene: Scene;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = ({ x, y, level }: LandscapeObject) => new Position(x, y, level);
    const seen = (id: number, where: Position) => scene.world.findObjectAtLocation(self(), id, where);
    const use = async (object: LandscapeObject, option: string, ticks: number) => {
        const { cacheOriginal } = seen(object.objectId, at(object));
        const config = findObject(object.objectId);
        await self().actionPipeline.call('object_interaction', self(), object, config, at(object), option, cacheOriginal);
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
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('climbs every staircase, and back again from where each lands', async () => {
        const stairs = placedIn(TOWNS, [12536, 12538, 7056, 7057]);
        expect(stairs).toHaveLength(4);
        expect(await thereAndBack(scene, time, stairs)).toEqual([]);
    }, 300_000);

    it("goes on up and down from the Wizards' Tower's middle floor", async () => {
        const [middle] = placedIn(TOWNS, [12537]);
        for (const [option, level] of [
            ['climb-up', 2],
            ['climb-down', 0],
        ] as const) {
            self().teleport(new Position(3104, 3161, 1));
            await time.advance(1);
            await use(middle, option, 4);
            expect(self().position).toMatchObject({ x: 3104, y: 3161, level });
        }
    });

    it.each([
        ["Lumbridge Castle's trapdoor", 14879, 14880, 1],
        ["the trapdoors to Draynor's sewers", 6434, 6435, 2],
    ])(
        'opens %s, climbs down from every side and out again, and shuts it',
        async (_, shutId, openId, count) => {
            const trapdoors = placedIn(TOWNS, [shutId]);
            expect(trapdoors).toHaveLength(count);
            for (const trapdoor of trapdoors) {
                const open = { ...trapdoor, objectId: openId };
                self().teleport(at(trapdoor));
                await time.advance(1);
                await use(trapdoor, 'open', 3);
                expect(seen(openId, at(trapdoor)).object).toBeTruthy();
                expect(await thereAndBack(scene, time, [open])).toEqual([]);
                self().teleport(at(trapdoor));
                await time.advance(1);
                await use(open, 'close', 3);
                expect(seen(openId, at(trapdoor)).object).toBeFalsy();
                expect(seen(shutId, at(trapdoor)).cacheOriginal).toBe(true);
            }
        },
        300_000,
    );

    it('swings every door, and back again', async () => {
        const swings: Record<number, number> = {
            1506: 1507,
            1508: 1511,
            12444: 12445,
            12446: 12447,
            12448: 12449,
            14751: 14753,
            14752: 14754,
        };
        const doors = placedIn(TOWNS, Object.keys(swings).map(Number));
        expect(doors).toHaveLength(13);
        const wrong: string[] = [];
        for (const door of doors) {
            const name = `${door.objectId} at ${door.x},${door.y}`;
            self().teleport(at(door));
            await time.advance(1);
            await use(door, 'open', 3);
            const open = swungTo(swings[door.objectId], door);
            if (!open || seen(door.objectId, at(door)).object) {
                wrong.push(`${name} does not open`);
                continue;
            }
            await use(open, 'close', 3);
            if (!seen(door.objectId, at(door)).object || swungTo(swings[door.objectId], door)) {
                wrong.push(`${name} does not shut again`);
            }
        }
        expect(wrong).toEqual([]);
    }, 120_000);
});
