import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { onFoot } from './util/on-foot';
import { SentToPlayer } from './util/sent';

/**
 * Two places nobody could get into, though everything in them was built: walked into from outside and out again, click by click,
 * with nobody moved in between. The Lava Maze's ladders are Lost City 377's, the Slayer Tower's stairs OSRS's recordings'.
 */
const LEVER_IN = 1816;
const LEVER_OUT = 1817;
const BIGDOOR_OPEN = 46;

const visit = async (seed: number, at: { x: number; y: number }) => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({ at, skills: { hitpoints: 99 } });
    const { player, time } = await scene.begin();
    await time.advance(2);
    return {
        scene,
        player,
        time,
        sent: new SentToPlayer(scene.world.findPlayer(scene.username)!, scene.world),
        ...onFoot(scene, player, time),
    };
};

describe('walked in and out', () => {
    let scene: Scene | undefined;
    afterEach(async () => {
        await scene?.destroy();
    });

    it("the King Black Dragon's lair, by the hut in the Wilderness, its ladder and the lever", async () => {
        const outside = { x: 3004, y: 3849 };
        const way = await visit(1765, outside);
        ({ scene } = way);
        const { where, walk, use } = way;
        await use(1596, [3008, 3849], 'Open');
        await use(1765, [3017, 3849], 'Climb-down');
        expect(where()).toEqual([3069, 10255, 0]);
        await use(LEVER_IN, [3067, 10253], 'Pull');
        expect(where()).toEqual([2271, 4680, 0]);
        await use(LEVER_OUT, [2271, 4680], 'Pull');
        expect(where()).toEqual([3067, 10254, 0]);
        await use(1766, [3069, 10256], 'Climb-up');
        expect(where()).toEqual([3016, 3849, 0]);
        await walk([outside.x, outside.y]);
    }, 240_000);

    it("the Lava Maze's dungeon, by the ladder in the middle of the maze", async () => {
        const outside = { x: 3073, y: 3856 };
        const way = await visit(1767, outside);
        ({ scene } = way);
        const { where, walk, use } = way;
        await use(1597, [3071, 3856], 'Open');
        await use(1767, [3069, 3856], 'Climb-down');
        expect(where()).toEqual([3016, 10249, 0]);
        await use(1768, [3017, 10249], 'Climb-up');
        expect(where()).toEqual([3070, 3856, 0]);
        await walk([outside.x, outside.y]);
    }, 240_000);

    it('the Slayer Tower, to the gargoyles at the top', async () => {
        const outside = { x: 3428, y: 3530 };
        const way = await visit(4493, outside);
        ({ scene } = way);
        const { where, walk, use, sees, sent } = way;
        await use(4487, [3428, 3535], 'Open');
        const trail = await use(4493, [3434, 3537], 'Climb-up');
        expect(where()).toEqual([3433, 3537, 1]);
        // Two ticks at its foot, then up (OSRS cap4056 t2609 to t2611)
        const up = trail.indexOf('3433,3537,1');
        const foot = trail[up - 1];
        expect(trail.filter(tile => tile === foot)).toHaveLength(2);
        await walk([3427, 3557]);
        sent.sounds.length = 0;
        // Through it, and it is shut again
        await use(10527, [3426, 3555], 'Open');
        expect(where()).toEqual([3426, 3555, 1]);
        expect(await sees(10527, [3426, 3555])).toBe(true);
        expect(sent.sounds.map(({ id }) => id)).toContain(BIGDOOR_OPEN);
        await walk([3412, 3538]);
        await use(4495, [3413, 3540], 'Climb-up');
        expect(where()).toEqual([3417, 3540, 2]);
        await walk([3445, 3553]);
        await use(5126, [3445, 3554], 'Open');
        // Past the door, and back
        await walk([3445, 3557]);
        await walk([3420, 3540]);
        await use(4496, [3415, 3540], 'Climb-down');
        expect(where()).toEqual([3412, 3540, 1]);
        await walk([3426, 3554]);
        await use(10529, [3427, 3555], 'Open');
        expect(where()).toEqual([3427, 3556, 1]);
        await walk([3433, 3537]);
        await use(4494, [3434, 3537], 'Climb-down');
        expect(where()).toEqual([3438, 3537, 0]);
        // Round the hall, corner by corner, to the doors, which shut by themselves after five minutes
        for (const corner of [
            [3436, 3554],
            [3421, 3555],
            [3427, 3549],
            [3421, 3545],
            [3428, 3537],
        ] as const) {
            await walk([...corner]);
        }
        if (await sees(4487, [3428, 3535])) {
            await use(4487, [3428, 3535], 'Open');
        }
        await walk([outside.x, outside.y]);
    }, 240_000);
});
