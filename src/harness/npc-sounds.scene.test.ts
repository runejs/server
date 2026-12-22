import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * NPCs' own sounds (plans/server/review/combat-npcs.md NF-BB-5, NF-BW-5, NF-WB-8; ids by their bytes,
 * data/config/registry/sound-names.json): struck by a player, each makes its hit sound to them, and its attack sound
 * as it strikes back. Karil's is the crossbow's (2695), recorded; the bloodworm's are the leech's (604/603), recorded;
 * the wall beast's its own (893/896), not its grab's swipe.
 */
const AT = { x: 3222, y: 3218 };

describe.each([
    ['Karil the Tainted', 'rs:karil_the_tainted', 'Karil the Tainted', 2695, 516],
    ['a bloodworm', 'rs:bloodworm', 'Bloodworm', 604, 603],
    ['a wall beast', 'rs:wall_beast', 'Wall Beast', 893, 896],
])('%s', (_name, key, name, attack, hit) => {
    let scene: Scene;
    let heard: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 433 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 1, defence: 1, hitpoints: 99, slayer: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        const seen: Observation[] = (await time.advance(24)).observations;
        heard = seen.filter(o => /PlaySound/.test(o.type)).map(o => Number(o.soundId));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('makes its own hit and attack sounds', () => {
        expect(heard).toContain(hit);
        expect(heard).toContain(attack);
    });
});
