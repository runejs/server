import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The river by the Coal Trucks and its log, which takes Agility 20: the log's two tiles can be stood on, and touch the banks at their corners
 * only. The client plans no step past water; the server takes those of a follower by itself, and used to lead one of no Agility over the log.
 */
describe('following somebody who stands across a river', () => {
    const EAST_BANK = { x: 2602, y: 3476, level: 0 };
    /** From here a follower's steps would be straight over the log: 2601 and 2600,3477, then 2599,3478. */
    const WEST_BANK = { x: 2598, y: 3479, level: 0 };
    const LOG_WEST_END = 2599;

    let scene: Scene;
    let player: PlayerChannel;
    let leader: PlayerChannel;
    let time: Lockstep;
    const stoodAt: { x: number; y: number }[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 49 });
        scene.placePlayer({ at: EAST_BANK });
        scene.placeSecondPlayer({ at: WEST_BANK });
        const begun = await scene.begin();
        player = begun.player;
        leader = begun.second!;
        time = begun.time;
        await leader.walkTo(WEST_BANK.x - 1, WEST_BANK.y + 1);
        await time.advance(3);

        const view = (await player.look(12)).entities.find(({ type, at }) => type === 'player' && at.x < LOG_WEST_END);
        const follower = scene.world.findPlayer(scene.username)!;
        await player.click(view!.ref, 'Follow');
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            stoodAt.push({ x: follower.position.x, y: follower.position.y });
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the leader on the far bank, a step from where they came', () => {
        const lead = scene.world.findPlayer(scene.secondUsername)!;
        expect(lead.lastMovementPosition).toMatchObject({ x: WEST_BANK.x, y: WEST_BANK.y });
    });

    it('leaves the follower on their own bank', () => {
        expect(stoodAt.filter(({ x }) => x < EAST_BANK.x)).toEqual([]);
    });
});
