import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Scene } from './scene';

/**
 * Ahrim the Blighted's curses (Confuse 1163, Weaken 1164, Curse 1165) lower a stat and do no damage; only his Fire
 * Wave hurts (plans/server/review/combat-npcs.md row 13, NF-AH-5/7). Every drop in the player's Hitpoints comes with a
 * splat they can see, and he does cast curses meanwhile.
 */
describe('Ahrim the Blighted casting at a player', () => {
    let scene: Scene;
    let hidden: { tick: number; lost: number }[];
    let curses: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 431 });
        const AT = { x: 3222, y: 3218 };
        scene.placePlayer({ at: AT, skills: { defence: 1, magic: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const ahrim = await scene.spawnNpc('rs:ahrim_the_blighted', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        turnOn(ahrim as Npc, me);
        hidden = [];
        curses = 0;
        let before = me.skills.hitpoints.level;
        for (let tick = 0; tick < 300; tick++) {
            const step = await time.advance(1);
            const now = me.skills.hitpoints.level;
            const seen = step.observations.filter(o => o.type === 'self.hit').reduce((sum, o) => sum + Number(o.damage), 0);
            curses += step.observations.filter(o => o.type === 'npc.animation' && [1163, 1164, 1165].includes(Number(o.animation))).length;
            if (before - now > seen) {
                hidden.push({ tick: step.tick, lost: before - now - seen });
            }
            before = now;
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('casts curses, and never takes Hitpoints without a splat', () => {
        expect(curses).toBeGreaterThan(0);
        expect(hidden).toEqual([]);
    });
});
