import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { LADDERS } from '@plugins/world/fremennik/waterbirth-ladders';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { placedIn, thereAndBack } from './util/there-and-back';
import { Traveller, placeJarvald, placeSupports } from './util/waterbirth';

/**
 * The way to the Dagannoth Kings and back, on foot from Rellekka, by two players as in 2006: over with Jarvald, into the cave, through
 * two of the three doors, past the door-supports, and down and up every ladder between. The world is without its monsters.
 */
const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const kit = {
    skills: { ranged: 50, hitpoints: 50 },
    inventory: [{ itemId: gameId('rs:coins'), amount: 1000 }],
    equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 50 } },
    settings: { runEnabled: true },
};

/** From the iron ladder to the Kings: the tiles walked in each room, the ladder at the end of it, and where that leads. */
const DOWN: { walk: [number, number][]; ladder: number }[] = [
    { walk: [[1807, 4405]], ladder: 10195 },
    { walk: [[1822, 4404]], ladder: 10198 },
    { walk: [[1834, 4390]], ladder: 10199 },
    { walk: [[1812, 4394]], ladder: 10201 },
    { walk: [[1799, 4389]], ladder: 10203 },
    { walk: [[1798, 4383]], ladder: 10205 },
    { walk: [[1802, 4370]], ladder: 10207 },
    { walk: [[1825, 4362]], ladder: 10209 },
    { walk: [[1863, 4370]], ladder: 10211 },
    { walk: [[1864, 4387]], ladder: 10213 },
    { walk: [[1890, 4406]], ladder: 10215 },
    {
        walk: [
            [1886, 4391],
            [1910, 4367],
        ],
        ladder: 10230,
    },
];
const UP: typeof DOWN = [
    { walk: [], ladder: 10229 },
    {
        walk: [
            [1886, 4391],
            [1890, 4409],
        ],
        ladder: 10216,
    },
    { walk: [[1864, 4390]], ladder: 10214 },
    { walk: [[1863, 4373]], ladder: 10212 },
    { walk: [[1828, 4362]], ladder: 10210 },
    { walk: [[1802, 4370]], ladder: 10208 },
    { walk: [[1799, 4382]], ladder: 10206 },
    { walk: [[1799, 4386]], ladder: 10204 },
    { walk: [[1809, 4394]], ladder: 10202 },
    { walk: [[1834, 4387]], ladder: 10200 },
    { walk: [[1825, 4404]], ladder: 10197 },
    { walk: [[1810, 4405]], ladder: 10196 },
    { walk: [[1799, 4406]], ladder: 10193 },
];

describe('the way to the Dagannoth Kings', () => {
    let scene: Scene;
    let time: Lockstep;
    let one: Traveller;
    let two: Traveller;
    let supports: { west: Npc; north: Npc };

    const both = [() => one, () => two];
    const climb = async (rooms: typeof DOWN, option: string[]) => {
        for (const { walk, ladder } of rooms) {
            await one.walk(...walk);
            const { to, at } = LADDERS.find(({ id }) => id === ladder)!;
            const isUp = option.includes('Climb-up') && (await offers(ladder, 'Climb-up'));
            await one.take(ladder, isUp ? 'Climb-up' : 'Climb-down', to);
            expect(one.at).not.toEqual(at);
        }
    };
    const offers = async (ladder: number, option: string): Promise<boolean> =>
        !!(await one.client.look(8)).entities.find(({ type, id }) => type === 'object' && id === ladder)?.options.includes(option);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2595 });
        await placeJarvald(scene);
        supports = await placeSupports(scene);
        scene.placePlayer({ at: { x: 2621, y: 3680 }, ...kit });
        scene.placeSecondPlayer({ at: { x: 2622, y: 3680 }, ...kit });
        const begun = await scene.begin();
        time = begun.time;
        one = new Traveller(scene.world.findPlayer(scene.username)!, begun.player, time);
        two = new Traveller(scene.world.findPlayer(scene.secondUsername)!, begun.second!, time);
        await time.advanceAll(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('goes over the sea and into the cave', async () => {
        for (const player of both.map(each => each())) {
            await player.speakTo('Jarvald', 'Talk-to');
            await player.choose('What Jarvald is doing.', 'Can I come?', 'YES');
            await player.until('the island', () => player.isAt(2543, 3760), 20);
            await player.hear('I suggest you head to the cave with some urgency outerlander');
            await player.next();
            await player.walk([2526, 3767], [2511, 3758], [2523, 3740]);
            await player.use(8929, 'Enter');
            await player.hear('DANGER! High risk of death!');
            await player.choose("No, I'm holding too much stuff!");
            await time.advanceAll(2);
            expect(player.at).toEqual([2523, 3740, 0]);
            await player.use(8929, 'Enter');
            await player.choose("Go in, I don't mind dying!");
            await player.until('the cave', () => player.isAt(2442, 10146), 5);
            await time.advanceAll(2);
        }
    }, 240_000);

    it('goes through the doors on two paths, two players opening each', async () => {
        await one.walk([2482, 10154], [2490, 10162]);
        await two.walk([2482, 10154], [2490, 10164]);
        await two.use(8958, 'Open');
        await time.advanceAll(3);
        await Promise.all([one.client.walkTo(2490, 10146), two.client.walkTo(2490, 10148)]);
        await one.until('both to stand at the middle door', () => one.isAt(2490, 10146) && two.isAt(2490, 10148), 30);
        await one.use(8959, 'Open');
        await time.advanceAll(3);
        await Promise.all([one.client.walkTo(2492, 10147), two.client.walkTo(2492, 10163)]);
        await one.until('both to be within', () => one.isAt(2492, 10147) && two.isAt(2492, 10163), 30);
    }, 240_000);

    it("knocks down each other's door, and meets within", async () => {
        await one.walk([2528, 10147], [2542, 10143]);
        await two.walk([2528, 10163], [2540, 10163], [2545, 10146]);
        await one.clickNpc(supports.north, 'Destroy');
        await two.clickNpc(supports.west, 'Destroy');
        await one.until('both doors to lie there', () => supports.north.key === 'rs:door:2448' && supports.west.key === 'rs:door:2445', 20);
        await one.walk([2544, 10143]);
        await two.walk([2544, 10144]);
    }, 240_000);

    it('climbs down to the Kings, and up again', async () => {
        await one.take(10177, 'Climb-down', [1799, 4406, 3]);
        await climb(DOWN, ['Climb-up', 'Climb-down']);
        expect(one.at).toEqual([2900, 4449, 0]);
        // One who logs out in the lair is there still, and gets out
        await scene.relog(time);
        one = new Traveller(scene.world.findPlayer(scene.username)!, one.client, time);
        expect(one.at).toEqual([2900, 4449, 0]);
        await climb(UP, ['Climb-up']);
        expect(one.at).toEqual([2545, 10143, 0]);
    }, 600_000);

    it('goes out alone the way they came, and home with Jarvald', async () => {
        await one.until('the doors to stand again', () => supports.west.key === 'rs:door_support:2443');
        await one.clickNpc(supports.west, 'Destroy');
        await one.until('the door to lie there', () => supports.west.key === 'rs:door:2445', 20);
        await one.walk([2542, 10143], [2504, 10147], [2492, 10147]);
        await one.use(8959, 'Open');
        await one.until('the way out', () => one.isAt(2490, 10147), 12);
        await time.advanceAll(6);
        await one.walk([2482, 10154], [2470, 10154], [2442, 10146]);
        await one.take(8966, 'Climb', [2523, 3740, 0]);
        await one.walk([2511, 3758], [2526, 3767], [2543, 3760]);
        await one.speakTo('Jarvald', 'Travel');
        await one.choose('I wish to return to Rellekka.');
        await one.hear('Then let us away;');
        await one.next();
        await one.until('Rellekka', () => one.isAt(2620, 3685), 20);
    }, 240_000);

    it('takes the mountain for a way out as well as in, asked which way or told', async () => {
        await two.use(10177, 'Climb');
        await two.hear('Climb up or down the ladder?');
        await two.choose('Climb Up.');
        await two.until('the mountain top', () => two.isAt(2544, 3741), 6);
        await time.advanceAll(2);
        await two.take(8930, 'Enter', [2545, 10143, 0]);
        await two.take(10177, 'Climb-up', [2544, 3741, 0]);
    }, 120_000);

    it('lets nobody down under the Lighthouse, whose cellar has no way out', async () => {
        two.me.teleport(new Position(1975, 4407, 3));
        await time.advanceAll(3);
        await two.use(10194, 'Climb-up');
        await time.advanceAll(4);
        expect(two.heard).toContain('You need to have completed Horror from the Deep in order to do this.');
        expect(two.at).toEqual([1975, 4407, 3]);
    }, 120_000);

    it('sends one who dies there to where the dead go', async () => {
        dealDamage(two.me, { damage: 99 });
        await two.until('them to be gone', () => two.at[2] === 0 && two.at[1] < 4000, 20);
    }, 120_000);

    it('has a way back from every ladder, whichever side it is taken from', async () => {
        // The Kings' own two, on one level, are climbed above
        const ids = LADDERS.map(({ id }) => id).filter(id => id !== 10229 && id !== 10230);
        const placed = placedIn({ west: 1790, east: 1985, south: 4350, north: 4415 }, ids);
        expect(placed.map(({ objectId }) => objectId).sort()).toEqual([...ids].sort());
        expect(await thereAndBack(scene, one.client, time, placed)).toEqual([]);
    }, 900_000);
});
