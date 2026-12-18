import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Following another player, as 2004Scape's engine has it (op3 and followX): every tick the follower takes the game's
 * naive step towards the tile the leader last stepped from, straight at it or along one axis, and never finds a way
 * round anything. On open ground that puts them on the leader's heels. A leader who runs while the follower walks
 * gets ahead, and once they are round the end of a fence and down its far side, the follower steps straight at them
 * and is left pressed against it. It used to find a route, so the follower went round too.
 */
describe('following another player', () => {
    const FENCE = 2068;
    const FENCE_COLUMN = 3224;

    let scene: Scene;
    let player: PlayerChannel;
    let leader: PlayerChannel;
    let time: Lockstep;

    let behindOnOpenGround = false;
    let followerAtTheFence = { x: 0, y: 0 };
    let leaderBeyond = { x: 0, y: 0 };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 48 });
        scene.placePlayer({ at: { x: 3220, y: 3214, level: 0 } });
        scene.placeSecondPlayer({ at: { x: 3222, y: 3214, level: 0 }, settings: { runEnabled: true } });
        // A long fence on the west edge of column 3224, from 3216 to 3228: the way east is round its north end
        for (let y = 3216; y <= 3228; y++) {
            scene.spawnObject({ id: FENCE, at: { x: FENCE_COLUMN, y }, type: 0, orientation: 0 });
        }
        const begun = await scene.begin();
        player = begun.player;
        leader = begun.second!;
        time = begun.time;
        await time.advance(3);
        const follower = scene.world.findPlayer(scene.username)!;
        const lead = scene.world.findPlayer(scene.secondUsername)!;

        const view = (await player.look(6)).entities.find(e => e.type === 'player' && e.at.x === 3222 && e.at.y === 3214);
        await player.click(view!.ref, 'Follow');
        await time.advance(2);

        // North along open ground
        await leader.walkTo(3222, 3221);
        await time.advance(10);
        behindOnOpenGround = !!lead.lastMovementPosition && follower.position.equals(lead.lastMovementPosition);

        // Round the north end of the fence and down its far side, running ahead
        await leader.walkTo(3226, 3217);
        await time.advance(20);
        followerAtTheFence = { x: follower.position.x, y: follower.position.y };
        leaderBeyond = { x: lead.position.x, y: lead.position.y };
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("walks on the leader's heels on open ground, on the tile they last stepped from", () => {
        expect(behindOnOpenGround).toBe(true);
    });

    it('is left pressed against the fence once the leader, running ahead, is down its far side', () => {
        expect(leaderBeyond.x).toBeGreaterThanOrEqual(FENCE_COLUMN);
        expect(followerAtTheFence.x).toBe(FENCE_COLUMN - 1);
    });
});
