import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Heard, listen } from './util/listen';

/**
 * What doors, gates and curtains sound of as a player opens and shuts them, by OSRS's recordings of these very ones
 * (plans/server/review/sounds-outside-quests.md, "Doors and gates"): opened and shut by the mouse, and heard in the client.
 */
interface Recorded {
    /** The shut leaf, where the map has it. */
    shut: number;
    at: [x: number, y: number];
    open: number;
    sounds: [opening: number, shutting: number];
}

const DOORS: [string, Recorded][] = [
    // nicedoor_open and nicedoor_close: 3243 t3608, t3610
    ["the Goblin Village's double doors", { shut: 12446, open: 12447, at: [2957, 3509], sounds: [81, 80] }],
    // nicedoor_open: 1441; its shutting by the Goblin Village's
    ["a nicely fitted door in Seers' Village", { shut: 1533, open: 1534, at: [2642, 3432], sounds: [81, 80] }],
    // iron_door_open: 3250 t1866; its shutting not recorded and taken to be a cell's
    ['the barred doors under Taverley', { shut: 1542, open: 1543, at: [2892, 9826], sounds: [71, 70] }],
    // iron_door_open and grate_close: 469 t1485, t1489
    ["the members' gate south of Taverley", { shut: 1597, open: 1561, at: [2933, 3320], sounds: [71, 68] }],
    // curtain_open: 1788 t9173, t8903; the fur door 102 t5800, its shutting not recorded and taken to be a curtain's
    ["a desert tent's curtain", { shut: 1528, open: 1529, at: [3364, 2999], sounds: [59, 59] }],
    ["Rellekka's fur door", { shut: 4250, open: 4251, at: [2665, 3702], sounds: [59, 59] }],
];

describe('doors as recorded', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    /** The object of this kind on a tile or right beside it, as the client shows it. */
    const beside = async (id: number, [x, y]: [number, number]): Promise<string> => {
        const objects = (await player.look(6)).entities.filter(({ type }) => type === 'object');
        const found = objects.find(({ id: shown, at }) => shown === id && Math.abs(at.x - x) <= 1 && Math.abs(at.y - y) <= 1);
        if (!found) {
            throw new Error(`no ${id} by ${x},${y}: ${objects.map(object => `${object.id} at ${object.at.x},${object.at.y}`).join('; ')}`);
        }
        return found.ref;
    };
    const use = async (id: number, at: [number, number], option: string): Promise<number[]> => {
        await clickInView(player, time, await beside(id, at), option);
        heard.splice(0);
        await time.advance(5);
        return heard.splice(0).map(sound => sound.id);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 8180 });
        scene.placePlayer({ at: { x: 3222, y: 3222 }, skills: { ranged: 40 }, settings: { autoRetaliateEnabled: false } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(DOORS)(
        '%s, opened and shut',
        async (_, { shut, open, at, sounds }) => {
            scene.world.findPlayer(scene.username)!.teleport(new Position(...at, 0));
            await time.advance(3);
            expect([await use(shut, at, 'Open'), await use(open, at, 'Close')]).toEqual(sounds.map(sound => [sound]));
        },
        120_000,
    );

    // 2601 t65
    it("the Ranging Guild's door, gone in and out by", async () => {
        const door: [number, number] = [2658, 3438];
        scene.world.findPlayer(scene.username)!.teleport(new Position(2657, 3439, 0));
        await time.advance(3);
        const goingIn = await use(2514, door, 'Open');
        // It hangs shut again four ticks after its sound (2601 t69)
        await time.advance(3);
        expect([goingIn, await use(2514, door, 'Open')]).toEqual([[67], [67]]);
    }, 120_000);
});
