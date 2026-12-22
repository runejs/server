import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Giant Mole (plans/server/review/combat-npcs.md row 9): in the Mole Hole with her babies as LC 377's map has them;
 * not aggressive; turned on a player, she strikes (3312, crush, up to 21) with her sound (1642). Her burrowing waits on
 * research.
 */
const AT = { x: 3222, y: 3218 };
const count = (prefix: string) => activeWorld.npcList.filter(npc => npc?.exists && npc.key.startsWith(prefix)).length;

describe('the Giant Mole', () => {
    let scene: Scene;
    let moles: number;
    let babies: number;
    let unprovoked: boolean;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 577, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const mole = await scene.spawnNpc('rs:giant_mole', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        moles = count('rs:giant_mole');
        babies = count('rs:baby_mole');
        unprovoked = (await time.advance(12)).observations.some(o => o.type === 'self.hit');
        turnOn(mole as Npc, me);
        seen = (await time.advance(24)).observations;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is in the Mole Hole with her babies', () => {
        // Hers, and the one this scene adds
        expect(moles).toBe(2);
        expect(babies).toBe(30);
    });

    it('leaves a player be until she is set on them', () => {
        expect(unprovoked).toBe(false);
    });

    it('strikes with her own sequence and sound, never above 21', () => {
        expect(seen.some(o => o.type === 'npc.animation' && Number(o.animation) === 3312)).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === 1642)).toBe(true);
        const hits = seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage));
        expect(hits.length).toBeGreaterThan(2);
        expect(Math.max(...hits)).toBeLessThanOrEqual(21);
    });
});
