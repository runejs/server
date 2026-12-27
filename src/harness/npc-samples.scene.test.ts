import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The sample NPC definitions written with data/NPCS.md, fought through the client: a cow and a giant rat each
 * take hits, fight back with their own animations and sounds, and die with their death animation.
 */
const PLAYER = { x: 3222, y: 3218 };
const BRONZE_DAGGER = 1205;

describe.each([
    ['rs:cow', 'Cow', { attack: 59, death: 62, sound: 369 }],
    // Its 2006 model's own attack and death (giant_rat_update), not the old rig's 138 and 141
    ['rs:Giant_rat', 'Giant rat', { attack: 4933, death: 4935, sound: 710 }],
])('%s from the sample definitions', (key, name, expected) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let npc: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 59 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 40, strength: 40, hitpoints: 30 }, equipment: { main_hand: BRONZE_DAGGER } });
        npc = await scene.spawnNpc(key, { x: PLAYER.x + 1, y: PLAYER.y });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights back with its own animation and sound, and dies with its death animation', async () => {
        for (const id of [expected.attack, expected.death]) {
            expect((await player.animation(id)).exists).toBe(true);
        }
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        setHitpoints(npc, 50);
        await player.click(target.ref, 'Attack');
        const seen: Observation[] = [];
        // More than one blow can take, till it has struck once: by some dice the first is its death
        const struck = () => seen.some(({ type, animation }) => type === 'npc.animation' && animation === expected.attack);
        for (let tick = 0; tick < 40 && !struck(); tick++) {
            setHitpoints(npc, 50);
            seen.push(...(await time.advance(1)).observations);
        }
        setHitpoints(npc, 1);
        seen.push(...(await time.until({ observation: 'npc.animation', where: { animation: expected.death }, maxTicks: 80 })).observations);
        expect(seen.some(observation => observation.type === 'npc.animation' && observation.animation === expected.attack)).toBe(true);
        expect(seen.some(observation => observation.type === 'message.PlaySound' && observation.soundId === expected.sound)).toBe(true);
        expect(seen.some(observation => observation.type === 'npc.animation' && observation.animation === expected.death)).toBe(true);
        expect(scene.truth().npcs.find(found => found.index === npc.worldIndex)?.dying ?? true).toBe(true);
    });
});
