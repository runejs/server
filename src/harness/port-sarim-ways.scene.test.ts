import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Area, placedIn, thereAndBack } from './util/there-and-back';

/**
 * Port Sarim's and Rimmington's ways up and down: every one of these staircases, ladders, ships' ladders and trapdoors the
 * map has there is climbed from each side it can be used from, and climbed back from where it lands (OSRS's landings and Lost
 * City 377's scripts); the jeweller's door walked through both ways; and the broken ladder, which says so.
 */
const TOWNS: Area = { west: 2912, east: 3060, south: 3136, north: 3290 };
/** Entrana's and Karamja's ships have the same ladders. */
const SHIPS: Area = { west: 2780, east: 2860, south: 3225, north: 3340 };

/**
 * Three ships' holds nobody gets into, as the cache has them: the deck beside the ladder of Entrana's ship is a blocked tile,
 * and the ladder can be used from there alone; Pest Control's floor is blocked, and its way down is one no player trusts; the
 * Lady Lumbridge's way down is Dragon Slayer's.
 */
const SEALED_HOLDS = ['3052,3229', '3042,3198', '3049,3208'];

describe("Port Sarim's and Rimmington's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 75 });
        scene.placePlayer({ at: { x: 3013, y: 3248 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['the prison ladders and the jail roof', [9558, 9559, 9560], TOWNS, 6],
        ['the staircases', [9582, 9584, 9470, 9471], TOWNS, 8],
        ["the ladders between the ships' holds and decks", [272, 273], TOWNS, 12],
        ["the ships' sloping ladders", [245, 246], TOWNS, 12],
        ["the other ships' ladders", [272, 273, 245, 246], SHIPS, 8],
        ["the jeweller's ladder and the way down to the ice dungeon", [60, 9472], TOWNS, 2],
    ] as [string, number[], Area, number][])(
        'climbs %s, and back again from where each lands',
        async (_, ids, area, atLeast) => {
            const objects = placedIn(area, ids).filter(({ x, y }) => !SEALED_HOLDS.includes(`${x},${y}`));
            expect(objects.length).toBeGreaterThanOrEqual(atLeast);
            expect(await thereAndBack(scene, player, time, objects)).toEqual([]);
        },
        400_000,
    );

    it("walks through the jeweller's door, in and out", async () => {
        for (const [from, to] of [
            [3015, 3016],
            [3016, 3015],
        ]) {
            self().teleport(new Position(from, 3246, 0));
            await time.advance(4);
            const door = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === 59)!;
            await clickInView(player, time, door.ref, 'Open');
            await time.advance(6);
            expect([self().position.x, self().position.y]).toEqual([to, 3246]);
        }
    });

    it('says of a broken ladder that it is', async () => {
        // The one south of Varrock's west bank
        self().teleport(new Position(3187, 3413, 0));
        await time.advance(4);
        const broken = (await player.look(5)).entities.find(e => e.type === 'object' && e.id === 1752)!;
        await clickInView(player, time, broken.ref, 'Climb-up');
        await time.advance(4);
        expect((await player.look(0)).chat.map(line => line.text)).toContain("The ladder is broken, I can't climb it.");
        expect(self().position.level).toBe(0);
    });
});
