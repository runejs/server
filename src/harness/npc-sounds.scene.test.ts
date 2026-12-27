import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * NPCs' own sounds (plans/server/review/combat-npcs.md NF-BB-5, NF-BW-5, NF-WB-8; ids by their bytes,
 * data/config/registry/sound-names.json): struck by a player, each makes its hit sound to them, and its attack sound
 * as it strikes back. Karil's are the crossbow's (2695) and the wights' (1339/1338), recorded; a man's block is
 * 513, in 469 recorded ticks to none with 516; the maze's skeleton strikes with a sword (3eX72hQ7-PU, 24:28 on); the bloodworm's are the leech's (604/603), recorded;
 * the wall beast's its own (893/896), not its grab's swipe. The rest are recorded, or Lost City 377's (the mountain
 * troll, the thrower's block and death): plans/server/review/sounds-missing.md, "Monsters without their sounds". Each
 * is heard dying as well. A Black Guard's block (15, Jagex's "steel") is recorded too. The Weaponsmaster's block (23) is on film: XUJMpARk6BI, 26 February 2013, from 7:00 on, 83 times.
 */
const AT = { x: 3222, y: 3218 };

describe.each([
    ['Karil the Tainted', 'rs:karil_the_tainted', 'Karil the Tainted', [2695], 1339, 1338],
    ['a bloodworm', 'rs:bloodworm', 'Bloodworm', [604], 603, 602],
    ['a wall beast', 'rs:wall_beast', 'Wall Beast', [893], 896, 894],
    ['a man', 'rs:man', 'Man', [2566], 513, 512],
    ['a skeleton of the maze', 'rs:skeleton:750', 'Skeleton', [2548], 779, 777],
    ['the Weaponsmaster', 'rs:weaponsmaster', 'Weaponsmaster', [2548], 23, 512],
    ['an ankou', 'rs:ankou', 'Ankou', [924], 926, 925],
    ['a green dragon', 'rs:green_dragon', 'Green dragon', [408], 410, 409],
    ['a mountain troll', 'rs:mountain_troll', 'Mountain Troll', [861], 868, 866],
    ['a thrower troll', 'rs:thrower_troll', 'Thrower Troll', [871], 868, 866],
    ['a jogre', 'rs:jogre', 'Jogre', [449], 451, 450],
    ['a Black Guard', 'rs:black_guard', 'Black Guard', [417], 15, 418],
    ['a dagannoth that shoots', 'rs:dagannoth', 'Dagannoth', [1623], 1622, 1621],
    ['a skeletal wyvern, with its bite or its tail', 'rs:skeletal_wyvern', 'Skeletal Wyvern', [769, 773], 771, 770],
])('%s', (_name, key, name, attacks, hit, death) => {
    let scene: Scene;
    let heard: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 433 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 1, defence: 1, hitpoints: 99, slayer: 99 } });
        const spawned = await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        const seen: Observation[] = (await time.advance(24)).observations;
        queueHit(spawned, { source: scene.world.findPlayer(scene.username)!, damage: hitpointsOf(spawned), kind: 'hit', delay: 0 });
        seen.push(...(await time.advance(6)).observations);
        heard = seen.filter(o => /PlaySound/.test(o.type)).map(o => Number(o.soundId));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('makes its own hit, attack and death sounds', () => {
        expect(heard).toContain(hit);
        expect(heard.some(id => attacks.includes(id))).toBe(true);
        expect(heard).toContain(death);
    });
});
