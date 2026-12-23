import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { Scene } from './scene';

/**
 * Two hits on an NPC in one tick reach the client together (npc-sync-task.ts; the 435 client reads a second hit in an
 * NPC's update as in a player's), with whatever else the update holds still read right after them.
 */
const AT = { x: 3222, y: 3218 };

describe('two hits on a giant in one tick', () => {
    let scene: Scene;
    let left: number;
    let seenLeft: { current: number; max: number } | null;
    let said: unknown;
    let nextTickHits: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 733 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99 } });
        scene.removeNpcsInView(AT);
        const giant = (await scene.spawnNpc('rs:hill_giant', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { player, time } = await scene.begin();
        await time.advance(2);
        dealDamage(giant, { damage: 9 });
        dealDamage(giant, { damage: 8 });
        giant.say('Ow.');
        const struck = await time.until({ observation: 'npc.hit', maxTicks: 4 });
        left = hitpointsOf(giant);
        const seen = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.index === giant.worldIndex);
        seenLeft = (seen as unknown as { hitpoints: typeof seenLeft }).hitpoints;
        said = struck.observations.find(o => o.type === 'npc.chat')?.text;
        nextTickHits = (await time.advance(2)).observations.filter(o => o.type === 'npc.hit').length;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the client show the health left after both, with neither put off', () => {
        expect(seenLeft).toEqual({ current: left, max: left + 17 });
        expect(nextTickHits).toBe(0);
    });

    it('leaves the rest of the update readable', () => {
        expect(said).toBe('Ow.');
    });
});
