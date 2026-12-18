import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import { Scene } from './scene';

/**
 * A player who logs out is gone to whoever was after them, as 2004Scape's engine drops a target that is logging out
 * (isValid): a player following them stops where they are rather than walking on to the tile they left, and an NPC
 * fighting them ends the fight and goes back to wandering. Both used to keep on after the empty tile.
 */
describe('a player who logs out', () => {
    let scene: Scene;
    let goblin: Npc;
    let followerStillFollowing = true;
    let followerMovedAfter = true;
    let goblinStillFighting = true;
    let goblinTarget: unknown = 'unset';

    beforeAll(async () => {
        scene = await Scene.create({ seed: 54 });
        scene.placePlayer({ at: { x: 3220, y: 3214, level: 0 } });
        scene.placeSecondPlayer({ at: { x: 3222, y: 3214, level: 0 }, skills: { hitpoints: 99, defence: 99 } });
        const { player, time } = await scene.begin();
        await time.advance(3);
        const follower = scene.world.findPlayer(scene.username)!;
        const leaving = scene.world.findPlayer(scene.secondUsername)!;

        goblin = await scene.world.spawnNpc('rs:goblin', new Position(3224, 3217, 0), 'SOUTH', 3);
        startCombat(goblin, leaving, npcStrategy(goblin));
        const view = (await player.look(6)).entities.find(e => e.type === 'player' && e.at.x === 3222 && e.at.y === 3214);
        await player.click(view!.ref, 'Follow');
        await time.advance(4);

        leaving.logout();
        await time.advance(1);
        const settledAt = follower.position.copy();
        await time.advance(5);
        followerStillFollowing = follower.interaction.active;
        followerMovedAfter = !follower.position.equals(settledAt);
        goblinStillFighting = goblin.interaction.active;
        goblinTarget = combatStateOf(goblin).target;
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stops a player following them where they are', () => {
        expect(followerStillFollowing).toBe(false);
        expect(followerMovedAfter).toBe(false);
    });

    it('ends the fight of an NPC that was after them', () => {
        expect(goblinStillFighting).toBe(false);
        expect(goblinTarget).toBeNull();
    });
});
