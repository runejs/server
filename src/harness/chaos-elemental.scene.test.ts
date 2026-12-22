import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Chaos Elemental (plans/server/review/combat-npcs.md rows 4, 22, 48): it stands west of the Rogues' Castle as LC
 * 377's map and the OSRS wiki place it; struck back, it makes its own sound (351); it dies with its own sequence (3147) and
 * sound (347), and is not back for 250 ticks (OSRS's 150 s until 2019), not the 14 it had.
 */
const NEAR = { x: 3261, y: 3922 };
const elemental = (): Npc | undefined => activeWorld.npcList.find(npc => npc?.exists && npc.key === 'rs:chaos_elemental');

describe('the Chaos Elemental', () => {
    let scene: Scene;
    let found: { x: number; y: number } | undefined;
    let struck: Observation[];
    let died: Observation[];
    let backSoon: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 569, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: NEAR, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 3000);
        const it = elemental()!;
        found = { x: it.position.x, y: it.position.y };
        // It sets on the player, who strikes back
        turnOn(it, me);
        // Until the player gets a blow in: Confusion may throw them off before they do
        struck = (await time.until({ observation: 'message.PlaySound', where: { soundId: 351 }, maxTicks: 80 })).observations;
        queueHit(it, { source: me, damage: hitpointsOf(it), kind: 'hit', delay: 0 });
        died = (await time.advance(12)).observations;
        await time.advance(30);
        backSoon = elemental() !== undefined;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('wanders near 3261,3927', () => {
        expect(Math.abs(found!.x - 3261)).toBeLessThanOrEqual(5);
        expect(Math.abs(found!.y - 3927)).toBeLessThanOrEqual(5);
    });

    it('makes its own sound when struck', () => {
        expect(struck.some(o => o.type === 'message.PlaySound' && o.soundId === 351)).toBe(true);
    });

    it('dies with its own sequence and sound, and is not back soon', () => {
        expect(died.some(o => o.type === 'npc.animation' && Number(o.animation) === 3147)).toBe(true);
        expect(died.some(o => o.type === 'message.PlaySoundAtPosition' && o.soundId === 347)).toBe(true);
        expect(backSoon).toBe(false);
    });
});
