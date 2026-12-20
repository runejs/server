import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Slayer monsters' own sounds (plans/server/review/combat-slayer-monsters.md F15, F17, F23, F26, F31; ids by their
 * bytes, data/config/registry/sound-names.json): struck by a player, each makes its hit sound to them, and its attack
 * sound as it strikes back.
 */
const AT = { x: 3222, y: 3218 };

describe.each([
    ['a pyrefiend', 'rs:pyrefiend', 'Pyrefiend', 696, 698],
    ['a bloodveld', 'rs:bloodveld', 'Bloodveld', 312, 314],
    ['a dust devil', 'rs:dust_devil', 'Dust devil', 414, 416],
    ['a mogre', 'rs:mogre', 'Mogre', 244, 246],
    ['an adolescent zygomite', 'rs:zygomite', 'Zygomite', 1960, 1962],
])('%s', (_name, key, name, attack, hit) => {
    let scene: Scene;
    let heard: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 409 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 1, defence: 1, hitpoints: 99, slayer: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        const seen: Observation[] = (await time.advance(24)).observations;
        heard = seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('makes its own hit and attack sounds', () => {
        expect(heard).toContain(hit);
        expect(heard).toContain(attack);
    });
});
