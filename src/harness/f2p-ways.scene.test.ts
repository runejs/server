import { Position } from '@engine/world/position';
import { TRAPDOOR_OPEN_TICKS } from '@plugins/objects/trapdoors/trapdoor.plugin';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { ObjectUser } from './util/object-user';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * The free towns' ways beyond Falador, Port Sarim and Varrock: the Wizards' Tower's and Draynor's stairs, Lumbridge Castle's
 * and Draynor's trapdoors, each climbed from every side it can be used from and back again, and the double doors of Al
 * Kharid's palace, Lumbridge Castle's dining room, the Dark Knights' Fortress and the Goblin Village.
 */
const TOWNS: Area = { west: 2940, east: 3310, south: 3136, north: 3650 };
const INVENTORY_TAB = 3;

describe("The free towns' ways", () => {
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
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        user = new ObjectUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('climbs every staircase, and back again from where each lands', async () => {
        const stairs = placedIn(TOWNS, [12536, 12538, 7056, 7057, 17143, 17155]);
        expect(stairs).toHaveLength(10);
        expect(await thereAndBack(scene, player, time, stairs)).toEqual([]);
    }, 300_000);

    it("lands south of the Black Knights' Fortress's stair, as recorded", async () => {
        const [stair] = placedIn(TOWNS, [17143]).filter(({ level }) => level === 0);
        self().teleport(new Position(3010, 3514));
        await time.advance(1);
        await use(stair, 'climb-up', 4);
        expect(self().position).toMatchObject({ x: 3010, y: 3514, level: 1 });
    });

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
        ["Lumbridge Castle's trapdoor", 14879, 14880, 1, 'by hand'],
        // The client offers no Close on these
        ["the trapdoors to Draynor's sewers", 6434, 6435, 2, 'by themselves'],
    ])(
        'opens %s, climbs down from every side and out again, and finds it shut again',
        async (_, shutId, openId, count, shuts) => {
            const trapdoors = placedIn(TOWNS, [shutId]);
            expect(trapdoors).toHaveLength(count);
            for (const trapdoor of trapdoors) {
                const open = { ...trapdoor, objectId: openId };
                self().teleport(at(trapdoor));
                await time.advance(1);
                await use(trapdoor, 'open', 5);
                expect(seen(openId, at(trapdoor)).object).toBeTruthy();
                expect(await thereAndBack(scene, player, time, [open])).toEqual([]);
                self().teleport(at(trapdoor));
                await time.advance(1);
                if (shuts === 'by hand') {
                    await use(open, 'close', 3);
                }
                for (let tick = 0; tick < TRAPDOOR_OPEN_TICKS && seen(openId, at(trapdoor)).object; tick++) {
                    expect(shuts).toBe('by themselves');
                    await time.advance(1);
                }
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
            12348: 1537,
            12349: 1517,
            12350: 1520,
            12444: 12445,
            12446: 12447,
            12448: 12449,
            14751: 14753,
            14752: 14754,
        };
        const doors = placedIn(TOWNS, Object.keys(swings).map(Number));
        expect(doors).toHaveLength(16);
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

    it.each([
        ['climbs the broken fence into the lumber yard', 2618, 'climb-over', [3305, 3492], [3305, 3493]],
        ["walks through the door of the swamp's shed", 2406, 'open', [3201, 3169], [3202, 3169]],
    ] as [string, number, string, number[], number[]][])('%s, and back', async (_, id, option, outside, inside) => {
        const [way] = placedIn(TOWNS, [id]);
        for (const [from, to] of [
            [outside, inside],
            [inside, outside],
        ]) {
            self().teleport(new Position(from[0], from[1], 0));
            await time.advance(1);
            await use(way, option, 8);
            expect([self().position.x, self().position.y]).toEqual(to);
        }
    });

    it('finds every cell door locked', async () => {
        const cells = placedIn(TOWNS, [9563]);
        expect(cells).toHaveLength(4);
        const said = jest.spyOn(self(), 'sendMessage');
        const heard = jest.spyOn(self(), 'playSound');
        for (const cell of cells) {
            self().teleport(at(cell));
            await time.advance(1);
            await use(cell, 'open', 4);
            expect(seen(9563, at(cell)).cacheOriginal).toBe(true);
        }
        expect(said.mock.calls.filter(([line]) => line === 'The door is securely locked.')).toHaveLength(4);
        expect(heard.mock.calls.filter(([sound]) => sound === 'rs:sound/locked')).toHaveLength(4);
        said.mockRestore();
        heard.mockRestore();
    });

    it('goes through the locked door by Edgeville with the brass key alone, both ways', async () => {
        const [door] = placedIn(TOWNS, [1804]);
        const [inside, outside] = [new Position(3115, 3450, 0), new Position(3115, 3449, 0)];
        const withItem = async (key: string) => {
            self().inventory.clear();
            self().giveItem(key);
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click('item:0', 'Use');
            const shown = (await player.look(5)).entities.find(({ type, id }) => type === 'object' && id === door.objectId)!;
            await clickInView(player, time, shown.ref, 'Use');
            await time.advance(8);
        };
        self().teleport(outside.copy());
        await time.advance(1);
        await use(door, 'open', 6);
        expect(self().position.equals(outside)).toBe(true);
        await withItem('rs:knife');
        expect(self().position.equals(outside)).toBe(true);
        await withItem('rs:brass_key');
        expect(self().position.equals(inside)).toBe(true);
        await withItem('rs:brass_key');
        expect(self().position.equals(outside)).toBe(true);
    });

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
