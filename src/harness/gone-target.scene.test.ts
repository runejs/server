import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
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

/**
 * A blow already on its way lands on a player who has taken a ladder (a teleport's is lost: core/departure.ts), and
 * auto-retaliate turns them on whoever struck it. The dungeons are on the same level as the land above them, 6,400 tiles
 * north, so that may be a very long way off.
 */
describe('a player who climbs out of a dungeon with a blow in the air', () => {
    const DUNGEON = { x: 3096, y: 9867 };
    const LUMBRIDGE = { x: 3222, y: 3218 };
    let scene: Scene;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 55 });
        scene.placePlayer({ at: DUNGEON, skills: { hitpoints: 99 } });
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('does not hold the world up looking for a way back to who struck it', async () => {
        const { time } = await scene.begin();
        await time.advance(2);
        const player = scene.world.findPlayer(scene.username)!;
        const goblin = await scene.world.spawnNpc('rs:goblin', new Position(DUNGEON.x + 3, DUNGEON.y, 0), 'WEST', 0);
        const chunks = () => (scene.world.chunkManager as unknown as { chunkMap: Map<string, unknown> }).chunkMap.size;

        queueHit(player, { source: goblin, damage: 1, kind: 'hit', combatType: 'ranged', delay: 3 });
        player.teleport(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0));
        await time.advance(1);
        const [before, startedAt] = [chunks(), Date.now()];
        await time.advance(6);

        expect(combatStateOf(player).attackers.has(goblin)).toBe(true);
        // A search all the way makes a chunk of every 8 tiles of the void around: over two million
        expect(chunks() - before).toBeLessThan(2_000);
        expect(Date.now() - startedAt).toBeLessThan(30_000);
        expect(player.position.withinInteractionDistance(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0), 2)).toBe(true);
        expect(player.interaction.active).toBe(false);
    }, 120_000);
});
