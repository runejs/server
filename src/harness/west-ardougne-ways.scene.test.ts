import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { ObjectUser } from './util/object-user';
import { questAt } from './util/quest-at';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';
import { told } from './util/told';

/**
 * West Ardougne's ways: each is shut to whoever has not come so far in Plague City or Biohazard, open to whoever has, and lets out of the
 * houses and the camp anybody at all. Whoever stood in the town on the day the quests came gets out of it by the manhole.
 */
const TOWN: Area = { west: 2500, east: 2565, south: 3264, north: 3360 };
type Tile = [x: number, y: number, level?: number];
type QuestStage = [quest: string, stage: number | 'complete'];
const PLAGUE_CITY = 'rs:plague_city';
const BIOHAZARD = 'rs:biohazard';
/** Each way with a tile on either side, outside and in, the last stage it is shut at, the first it is open at, and what whoever is kept out is told. */
const WAYS: [string, number, string, Tile, Tile, QuestStage, QuestStage, string][] = [
    ["the wall's doors", 8739, 'open', [2559, 3300], [2556, 3300], [BIOHAZARD, 15], [BIOHAZARD, 'complete'], '...But they will not open.'],
    [
        'the plague house',
        2535,
        'open',
        [2533, 3272],
        [2533, 3271],
        [PLAGUE_CITY, 26],
        [PLAGUE_CITY, 28],
        'You notice a black cross on the door.',
    ],
    ["the Rehnisons' door", 2537, 'open', [2531, 3328], [2531, 3329], [PLAGUE_CITY, 20], [PLAGUE_CITY, 21], "Go away. We don't want any."],
    ["Bravek's office", 2528, 'open', [2529, 3314], [2530, 3314], [PLAGUE_CITY, 24], [PLAGUE_CITY, 25], "Go away, I'm busy!"],
    [
        "the training camp's gate",
        2039,
        'open',
        [2517, 3356],
        [2517, 3357],
        [BIOHAZARD, 15],
        [BIOHAZARD, 'complete'],
        'This is a restricted area.',
    ],
    ["the headquarters' front door", 2036, 'open', [2551, 3320], [2551, 3321], [BIOHAZARD, 0], [BIOHAZARD, 6], 'Who are you? Go away!'],
    ["the headquarters' back door", 2036, 'open', [2551, 3328], [2551, 3327], [BIOHAZARD, 10], [BIOHAZARD, 7], 'The door is locked.'],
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

    const atStage = (...[quest, stage]: QuestStage) => questAt(self(), quest, stage);

    it.each(WAYS)(
        '%s keeps out who has not come so far, and lets everybody out',
        async (_, id, option, outside, inside, before, after, refusal) => {
            self().equipment.clear();
            atStage(...before);
            const lines = told(self());
            expect(await from(outside, id, option)).toEqual(outside);
            await time.advance(3);
            expect(JSON.stringify([await player.interfaces(), lines])).toContain(refusal);
            self().interfaceState.closeAllSlots();
            // The wall is shut both ways until Biohazard is done
            expect(await from(inside, wayFrom(id, inside), option)).toEqual(id === 8739 ? inside : outside);
            self().interfaceState.closeAllSlots();

            atStage(...after);
            self().equipment.set(4, { itemId: gameId('rs:doctors_gown'), amount: 1 });
            self().teleport(tile(outside));
            await time.advance(1);
            await from(outside, id, option);
            await talkThrough(player, time);
            await time.advance(4);
            const { x, y } = self().position;
            expect([x, y]).toEqual(inside);
        },
    );

    it('lets nobody to the sick upstairs who is no doctor, and anybody away from them', async () => {
        const lines = told(self());
        self().equipment.clear();
        expect(await from([2546, 3325, 1], 2034, 'open')).toEqual([2546, 3325, 1]);
        expect(lines).toContain('The mourner is refusing to open the door.');
        expect(await from([2547, 3325, 1], 2034, 'open')).toEqual([2546, 3325, 1]);
        self().equipment.set(4, { itemId: gameId('rs:doctors_gown'), amount: 1 });
        expect(await from([2546, 3325, 1], 2034, 'open')).toEqual([2547, 3325, 1]);
    });

    it("hears the training camp's gate grate", async () => {
        atStage(BIOHAZARD, 'complete');
        const heard = jest.spyOn(self(), 'playSound');
        await from([2517, 3356], 2039, 'open');
        expect(heard.mock.calls.map(([sound]) => sound)).toEqual(['rs:sound/grate_open']);
        heard.mockRestore();
    });

    it("learns six times from the camp's dummies, and no seventh", async () => {
        const lines = told(self());
        const attack = self().skills.get('attack');
        const before = attack.exp;
        self().equipment.clear();
        const [dummy] = placedIn({ west: 2505, east: 2516, south: 3365, north: 3373 }, [2038]);
        self().teleport(new Position(dummy.x, dummy.y - 1, 0));
        await time.advance(2);
        for (let hit = 0; hit < 7; hit++) {
            await use(dummy, 'hit', 6);
        }
        expect(self().skills.get('attack').exp - before).toBe(300);
        expect(lines.filter(line => line === 'You hit the dummy.')).toHaveLength(6);
        expect(lines.at(-1)).toBe("There's no more to learn from hitting this dummy.");
    });

    it('goes both ways through the loose fence', async () => {
        expect(await from([2541, 3331], 2068, 'squeeze-through')).toEqual([2542, 3331]);
        expect(await from([2542, 3331], 2068, 'squeeze-through')).toEqual([2541, 3331]);
    });

    it("climbs the plague house's and the Rehnisons' stairs, and back again", async () => {
        const stairs = placedIn(TOWN, [2522, 2539, 2540]);
        expect(stairs).toHaveLength(3);
        expect(await thereAndBack(scene, player, time, stairs)).toEqual([]);
    }, 200_000);

    it('gets out by the manhole who stands in the town with neither quest begun, and never had a mask', async () => {
        atStage(PLAGUE_CITY, 0);
        atStage(BIOHAZARD, 0);
        self().equipment.clear();
        self().inventory.clear();
        const [manhole] = placedIn(TOWN, [2543]).filter(({ y }) => y < 3310);
        self().teleport(new Position(2540, 3300, 0));
        await time.advance(1);
        await player.walkTo(manhole.x + 1, manhole.y);
        await time.advance(16);
        await use(manhole, 'open');
        await use({ ...manhole, objectId: 2544 }, 'climb-down');
        const [mudPile] = placedIn({ west: 2510, east: 2524, south: 9732, north: 9764 }, [2533]);
        await player.walkTo(mudPile.x, mudPile.y);
        await time.advance(35);
        await use(mudPile, 'climb');
        expect(self().position).toMatchObject({ x: 2566, y: 3331 });
    });

    it('goes down each manhole, and up again by the pipe or by the mud pile', async () => {
        // Up the pipe it wants the mask on
        atStage(PLAGUE_CITY, 'complete');
        self().equipment.set(0, { itemId: gameId('rs:gas_mask'), amount: 1 });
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
