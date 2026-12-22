import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * How soon whoever is struck swings back (combat-state's flinchTicks; review combat-hits UA-4, UA-5): half the attack rate,
 * rounded up. A longsword's five ticks make it three, as do a five-tick NPC's.
 */
const AT = { x: 3222, y: 3218 };
const LONGSWORD = 1291;

describe('swinging back after half an odd attack rate', () => {
    let scene: Scene;
    let byPlayer: number;
    let byNpc: number;

    /** The ticks from the hit landing on `who` to their first swing. */
    const between = (seen: Observation[], hit: string, swing: string, anims?: number[]): number => {
        const struck = seen.find(o => o.type === hit)!.tick;
        return seen.find(o => o.type === swing && o.tick >= struck && (!anims || anims.includes(Number(o.animation))))!.tick - struck;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 709 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 99 }, equipment: { main_hand: { itemId: LONGSWORD, amount: 1 } } });
        scene.removeNpcsInView(AT);
        // Paladins attack every five ticks
        const paladin = (await scene.spawnNpc('rs:paladin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 2000);
        me.settings.autoRetaliateEnabled = false;
        queueHit(paladin, { source: me, damage: 1, kind: 'hit', combatType: 'melee', delay: 0 });
        byNpc = between((await time.advance(12)).observations, 'npc.hit', 'npc.animation', [412, 390, 386, 451, 400, 401, 422, 407]);
        paladin.interaction.cancel();
        paladin.freeze(100);
        await time.advance(12);
        me.settings.autoRetaliateEnabled = true;
        me.interaction.cancel();
        await time.advance(10);
        queueHit(me, { source: paladin, damage: 1, kind: 'hit', combatType: 'melee', delay: 0 });
        byPlayer = between((await time.advance(12)).observations, 'self.hit', 'self.animation');
        expect(hitpointsOf(paladin)).toBeGreaterThan(0);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a player with a longsword three ticks', () => {
        expect(byPlayer).toBe(3);
    });

    it('takes an NPC that attacks every five ticks three ticks', () => {
        expect(byNpc).toBe(3);
    });
});
