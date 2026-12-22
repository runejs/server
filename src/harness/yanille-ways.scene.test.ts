import * as config from '@engine/config/config-handler';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * Yanille's ways: the western houses' doors, the Watchtower's ladders from every side and back, with its guard's refusal once its
 * quest is on the server, the climb in by its window, and the Wizards' Guild's portals.
 */
const TOWN: Area = { west: 2528, east: 2600, south: 3076, north: 3122 };

describe("Yanille's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = () => [self().position.x, self().position.y, self().position.level];
    const at = ({ x, y, level }: LandscapeObject) => new Position(x, y, level);
    const seen = (id: number, on: Position) => scene.world.findObjectAtLocation(self(), id, on);
    const use = async (object: LandscapeObject, option: string, from?: [number, number, number], ticks = 8) => {
        if (from) {
            self().teleport(new Position(...from));
            await time.advance(1);
        }
        const { cacheOriginal } = seen(object.objectId, at(object));
        const objectConfig = config.findObject(object.objectId);
        await self().actionPipeline.call('object_interaction', self(), object, objectConfig, at(object), option, cacheOriginal);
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
        expect(await thereAndBack(scene, time, ladders)).toEqual([]);
    }, 200_000);

    it('is kept from the tower by its guard once Watchtower is on the server and not begun', async () => {
        const find = jest.spyOn(config, 'findQuest').mockImplementation(key => (key === 'rs:watchtower' ? ({ id: key } as never) : null));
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

    it('climbs in by the window at 18 Agility, and not at 17', async () => {
        const [wall] = placedIn(TOWN, [2299]);
        await use(wall, 'climb-up', [2548, 3119, 0]);
        expect(where()).toEqual([2548, 3119, 0]);
        expect(await told()).toContain('You need an Agility level of 18 to climb this wall.');
        self().interfaceState.closeAllSlots();
        self().skills.setLevel('agility', 18);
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
});
