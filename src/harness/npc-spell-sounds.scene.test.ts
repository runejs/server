import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * An NPC's own spell sounds as it lands, not as it is cast (combat/core/strategies/npc.ts; recorded for Steelwill, and Lost
 * City 377's npc_spell_success): the skeleton mage's rot (205) carries the flight's cycles as its delay.
 */
const AT = { x: 3222, y: 3218 };
const CAST = 717;
const ROT = 205;

describe('a skeleton mage casting at a player four tiles off', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 701 });
        scene.placePlayer({
            at: AT,
            skills: { hitpoints: 99, attack: 60, strength: 60, defence: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        const mage = (await scene.spawnNpc('rs:skeleton_mage', { x: AT.x + 2, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        turnOn(mage, me);
        seen = [];
        for (let i = 0; i < 12 && !seen.some(o => o.type === 'message.PlaySound' && o.soundId === ROT); i++) {
            // Each cast needs the stats its last one lowered back
            for (const skill of ['attack', 'strength', 'defence'] as const) me.skills.setLevel(skill, 60);
            seen.push(...(await time.advance(5)).observations);
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the rot heard as it lands', () => {
        const rot = seen.find(o => o.type === 'message.PlaySound' && o.soundId === ROT)!;
        expect(rot).toBeDefined();
        expect(seen.some(o => o.type === 'npc.animation' && Number(o.animation) === CAST && o.tick === rot.tick)).toBe(true);
        // At least the 46 cycles its flight takes before any distance
        expect(Number(rot.delay)).toBeGreaterThanOrEqual(46);
    });
});
