import * as config from '@engine/config/config-handler';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { leadsTo } from './util/leads-to';
import { ObjectUser } from './util/object-user';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';
import { trainedTo } from './util/trained-to';

/**
 * Yanille's ways: the western houses' doors, the Watchtower's ladders from every side and back, with its guard's refusal once its
 * quest is on the server, the climb in by its window, and the Wizards' Guild's portals.
 */
const TOWN: Area = { west: 2528, east: 2600, south: 3076, north: 3122 };

describe("Yanille's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ObjectUser;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = () => [self().position.x, self().position.y, self().position.level];
    const at = ({ x, y, level }: LandscapeObject) => new Position(x, y, level);
    const seen = (id: number, on: Position) => scene.world.findObjectAtLocation(self(), id, on);
    const use = async (object: LandscapeObject, option: string, from?: [number, number, number], ticks = 8) => {
        if (from) {
            self().teleport(new Position(...from));
            await time.advance(1);
        }
        await user.use(object, option);
        await time.advance(ticks);
    };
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
    const told = async () => JSON.stringify([await player.interfaces(), (await player.look(0)).chat]);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 81 });
        scene.placePlayer({ at: { x: 2546, y: 3108 }, skills: { agility: 17 } });
        ({ player, time } = await scene.begin());
        user = new ObjectUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("swings every door of the western houses', and back again", async () => {
        const swings: Record<number, number> = { 17089: 17090, 17091: 17092, 17093: 17094 };
        const doors = placedIn(TOWN, Object.keys(swings).map(Number));
        expect(doors).toHaveLength(9);
        const wrong: string[] = [];
        for (const door of doors) {
            await use(door, 'open', [door.x, door.y, door.level], 3);
            const open = swungTo(swings[door.objectId], door);
            const opened = open && !seen(door.objectId, at(door)).object;
            if (open) {
                await use(open, 'close', undefined, 3);
            }
            if (!opened || !seen(door.objectId, at(door)).object || swungTo(swings[door.objectId], door)) {
                wrong.push(`${door.objectId} at ${door.x},${door.y}`);
            }
        }
        expect(wrong).toEqual([]);
    });

    it("climbs the Watchtower's ladders, and back again from where each lands", async () => {
        const ladders = placedIn(TOWN, [2833, 17122, 2796, 2797]);
        expect(ladders).toHaveLength(4);
        expect(await thereAndBack(scene, player, time, ladders)).toEqual([]);
    }, 200_000);

    it('has a way out on foot for a player who teleports to the Watchtower: down its ladders, out of the tower and on to town', async () => {
        trainedTo(self(), 'magic', 58);
        self().inventory.add({ itemId: config.findItem('rs:watchtower_t_port')!.gameId, amount: 1 });
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Break');
        await time.advance(8);
        const landing = where();
        expect(landing[2]).toBe(2);
        expect(Math.max(Math.abs(landing[0] - 2933), Math.abs(landing[1] - 4713))).toBeLessThanOrEqual(2);
        const around: Area = { west: landing[0] - 6, east: landing[0] + 6, south: landing[1] - 6, north: landing[1] + 6 };
        const [top] = placedIn(around, [2797]);
        await use(top, 'climb-down', undefined, 12);
        expect(self().position.level).toBe(1);
        await use(placedIn(TOWN, [17122])[0], 'climb-down', undefined, 12);
        expect(self().position.level).toBe(0);
        // Out of the tower, walked in the client: it opens to the north, outside the town's wall
        await player.walkTo(2553, 3118);
        await time.advance(20);
        expect(where()).toEqual([2553, 3118, 0]);
        // And on from there, with every door left shut, round to Yanille's street and to East Ardougne's market
        expect(leadsTo(self().instance, [2553, 3118], [2560, 3098])).toBe(true);
        expect(leadsTo(self().instance, [2553, 3118], [2662, 3307])).toBe(true);
    }, 60_000);

    it('climbs to the tower the quest leaves once it is done, and down from there to Yanille', async () => {
        const find = jest.spyOn(config, 'findQuest').mockImplementation(key => (key === 'rs:watch_tower' ? ({ id: key } as never) : null));
        self().quests.push({ questId: 'rs:watch_tower', progress: 'complete', complete: true } as never);
        try {
            await use(placedIn(TOWN, [2796])[0], 'climb-up', [2549, 3112, 1]);
            expect(where()).toEqual([2933, 4712, 2]);
        } finally {
            find.mockRestore();
            self().quests = self().quests.filter(({ questId }) => questId !== 'rs:watch_tower');
        }
        const [top] = placedIn({ west: 2926, east: 2940, south: 4704, north: 4720 }, [2797]);
        await use(top, 'climb-down');
        expect(where()).toEqual([2549, 3112, 1]);
    });

    it('is kept from the tower by its guard once Watchtower is on the server and not begun', async () => {
        const find = jest.spyOn(config, 'findQuest').mockImplementation(key => (key === 'rs:watch_tower' ? ({ id: key } as never) : null));
        try {
            const [ladder] = placedIn(TOWN, [2833]);
            await use(ladder, 'climb-up', [2544, 3112, 0]);
            expect(where()).toEqual([2544, 3112, 0]);
            expect(await told()).toContain("You can't go up there.");
        } finally {
            find.mockRestore();
            self().interfaceState.closeAllSlots();
        }
    });

    it("pulls the lever at the Watchtower's top, to no effect", async () => {
        const said = jest.spyOn(self(), 'sendMessage');
        await use(placedIn(TOWN, [2794])[0], 'pull', [2543, 3114, 2]);
        expect(said.mock.calls.map(([line]) => line)).toEqual(['You pull the lever...', 'It had no effect.']);
        said.mockRestore();
    });

    it('climbs in by the window at 18 Agility, and not at 17', async () => {
        const [wall] = placedIn(TOWN, [2299]);
        await use(wall, 'climb-up', [2548, 3119, 0]);
        expect(where()).toEqual([2548, 3119, 0]);
        expect(await told()).toContain('You need an Agility level of 18 to climb this wall.');
        self().interfaceState.closeAllSlots();
        trainedTo(self(), 'agility', 18);
        const before = self().skills.agility.exp;
        await use(wall, 'climb-up', [2548, 3119, 0]);
        expect(where()).toEqual([2548, 3117, 1]);
        expect(self().skills.agility.exp - before).toBeCloseTo(31);
    });

    it.each([
        [2156, [3109, 3159, 0], "You teleport to the Wizards' tower."],
        [2157, [2907, 3333, 0], "You teleport to the Dark Wizards' tower."],
        [2158, [2703, 3406, 0], "You teleport to Thormac the Sorcerer's house."],
    ] as [number, number[], string][])("goes by the Wizards' Guild's portal %i", async (id, to, line) => {
        // Two stand back to back: the one facing the room is entered, and the other cannot be got at from there
        const reached: boolean[] = [];
        for (const portal of placedIn(TOWN, [id])) {
            await use(portal, 'enter', [2591, 3087, 2], 12);
            const through = self().position.level === 0;
            reached.push(through);
            if (through) {
                expect(where()).toEqual(to);
                expect(canStandAt(self().instance, self().position)).toBe(true);
                expect(await told()).toContain(line);
            } else {
                expect(await told()).toContain("I can't reach that!");
            }
        }
        expect(reached.filter(Boolean)).toHaveLength(1);
        expect(reached).toHaveLength(2);
    });

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
