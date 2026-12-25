import * as config from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { ObjectUser } from './util/object-user';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * West Ardougne's ways: every one is gone through and come back by, so nobody is shut in, and with its quest on the server each
 * keeps out who has not done it and still lets them out.
 */
const TOWN: Area = { west: 2500, east: 2565, south: 3264, north: 3360 };
type Tile = [x: number, y: number, level?: number];
/** Each way with a tile on either side, outside and in, the quest that keeps it, and what a player it keeps out is told. */
const WAYS: [string, number, string, Tile, Tile, string, string][] = [
    ["the wall's doors", 8739, 'open', [2559, 3300], [2556, 3300], 'rs:biohazard', '...But they will not open.'],
    ['the plague house', 2535, 'open', [2533, 3272], [2533, 3271], 'rs:plague_city', 'You notice a black cross on the door.'],
    ["the Rehnisons' door", 2537, 'open', [2531, 3328], [2531, 3329], 'rs:plague_city', "Go away. We don't want any."],
    ["Bravek's office", 2528, 'open', [2530, 3314], [2529, 3314], 'rs:plague_city', "Go away, I'm busy!"],
    ["the headquarters' front door", 2036, 'open', [2551, 3320], [2551, 3321], 'rs:biohazard', 'Who are you? Go away!'],
    ["the training camp's gate", 2039, 'open', [2517, 3356], [2517, 3357], 'rs:biohazard', 'This is a restricted area.'],
];

describe("West Ardougne's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ObjectUser;
    const self = () => scene.world.findPlayer(scene.username)!;
    const tile = ([x, y, level = 0]: Tile) => new Position(x, y, level);
    const use = async (object: LandscapeObject, option: string, ticks = 12) => {
        await user.use(object, option);
        await time.advance(ticks);
    };
    /** Uses the way from this tile, and says where that leaves the player. */
    const from = async (start: Tile, id: number, option: string): Promise<Tile> => {
        self().teleport(tile(start));
        await time.advance(1);
        const near = placedIn(TOWN, [id]).filter(o => Math.abs(o.x - start[0]) <= 2 && Math.abs(o.y - start[1]) <= 2);
        // The wall has a pair each side: the one on the player's own
        const [way] = near.sort(
            (a, b) => Math.abs(a.x - start[0]) + Math.abs(a.y - start[1]) - Math.abs(b.x - start[0]) - Math.abs(b.y - start[1]),
        );
        await use(way, option);
        const { x, y, level } = self().position;
        return level ? [x, y, level] : [x, y];
    };
    const wayFrom = (id: number, start: Tile) => (id === 8739 && start[0] < 2557 ? 8738 : id);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 80 });
        scene.placePlayer({ at: { x: 2561, y: 3300 } });
        ({ player, time } = await scene.begin());
        user = new ObjectUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(WAYS)('goes in by %s, and out again', async (_, id, option, outside, inside) => {
        expect(await from(outside, id, option)).toEqual(inside);
        expect(await from(inside, wayFrom(id, inside), option)).toEqual(outside);
    });

    it.each(WAYS)(
        'with its quest on the server, keeps out by %s who has not done it, but not in',
        async (_, id, option, outside, inside, quest, refusal) => {
            const find = jest.spyOn(config, 'findQuest').mockImplementation(key => (key === quest ? ({ id: quest } as never) : null));
            try {
                expect(await from(outside, id, option)).toEqual(outside);
                const told = JSON.stringify([await player.interfaces(), (await player.look(0)).chat]);
                expect(told).toContain(refusal);
                self().interfaceState.closeAllSlots();
                // The wall is shut both ways until Biohazard is done
                expect(await from(inside, wayFrom(id, inside), option)).toEqual(id === 8739 ? inside : outside);
            } finally {
                find.mockRestore();
                self().interfaceState.closeAllSlots();
            }
        },
    );

    it.each([
        [
            'the door upstairs in the headquarters',
            2034,
            'open',
            [2547, 3325, 1],
            'rs:biohazard',
            'The mourner is refusing to open the door.',
        ],
        ['the sewer pipe', 2542, 'climb-up', [2514, 9740], 'rs:plague_city', 'Nothing interesting happens.'],
    ] as [string, number, string, Tile, string, string][])(
        'with its quest on the server, is kept from %s until it is done',
        async (_, id, option, start, quest, refusal) => {
            const find = jest.spyOn(config, 'findQuest').mockImplementation(key => (key === quest ? ({ id: quest } as never) : null));
            const said = jest.spyOn(self(), 'sendMessage');
            try {
                const area = { west: start[0] - 3, east: start[0] + 3, south: start[1] - 4, north: start[1] + 4 };
                self().teleport(tile(start));
                await time.advance(1);
                await use(placedIn(area, [id])[0], option);
                expect(self().position.level).toBe(start[2] ?? 0);
                expect(Math.abs(self().position.y - start[1])).toBeLessThanOrEqual(2);
                expect(said.mock.calls.map(([line]) => line)).toContain(refusal);
            } finally {
                said.mockRestore();
                find.mockRestore();
            }
        },
    );

    it("hears the training camp's gate grate", async () => {
        const heard = jest.spyOn(self(), 'playSound');
        await from([2517, 3356], 2039, 'open');
        expect(heard.mock.calls.map(([sound]) => sound)).toEqual(['rs:sound/grate_open']);
        heard.mockRestore();
    });

    it("goes about the mourners' headquarters: the back door, the fence behind it and the door upstairs", async () => {
        expect(await from([2551, 3328], 2036, 'open')).toEqual([2551, 3327]);
        expect(await from([2551, 3327], 2036, 'open')).toEqual([2551, 3328]);
        expect(await from([2541, 3331], 2068, 'squeeze-through')).toEqual([2542, 3331]);
        expect(await from([2542, 3331], 2068, 'squeeze-through')).toEqual([2541, 3331]);
        expect(await from([2547, 3325, 1], 2034, 'open')).toEqual([2546, 3325, 1]);
        expect(await from([2546, 3325, 1], 2034, 'open')).toEqual([2547, 3325, 1]);
    });

    it("climbs the plague house's and the Rehnisons' stairs, and back again", async () => {
        const stairs = placedIn(TOWN, [2522, 2539, 2540]);
        expect(stairs).toHaveLength(3);
        expect(await thereAndBack(scene, player, time, stairs)).toEqual([]);
    }, 200_000);

    it('goes down each manhole, and up again by the pipe or by the mud pile', async () => {
        const manholes = placedIn(TOWN, [2543]);
        expect(manholes).toHaveLength(2);
        const sewer: Area = { west: 2510, east: 2524, south: 9732, north: 9764 };
        for (const [i, manhole] of manholes.entries()) {
            const at = new Position(manhole.x, manhole.y, 0);
            self().teleport(new Position(manhole.x + 1, manhole.y, 0));
            await time.advance(1);
            await use(manhole, 'open');
            await use({ ...manhole, objectId: 2544 }, 'climb-down');
            expect(self().position).toMatchObject({ x: 2514, y: 9739 });
            const [out] = placedIn(sewer, [i ? 2533 : 2542]);
            // The mud pile is the length of the sewer away: walked to before it can be seen
            await player.walkTo(out.x, out.y);
            await time.advance(i ? 35 : 2);
            await use(out, i ? 'climb' : 'climb-up');
            expect(self().position).toMatchObject(i ? { x: 2566, y: 3331 } : { x: 2529, y: 3304 });
            self().teleport(new Position(manhole.x + 1, manhole.y, 0));
            await time.advance(1);
            await use({ ...manhole, objectId: 2545, y: manhole.y - 1 }, 'close');
            expect(scene.world.findObjectAtLocation(self(), 2543, at).cacheOriginal).toBe(true);
            expect(scene.world.findObjectAtLocation(self(), 2544, at).object).toBeNull();
        }
    });

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
