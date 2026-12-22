import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * A player struck for damage cries out (LC 377's damage.rs2): a man one of human_hit2/3/4 (514-516), a woman
 * female_hit or female_hit2 (506, 508), twenty client cycles on; a hit of nothing makes no cry.
 */
describe.each([
    ['a man', 0, [514, 515, 516]],
    ['a woman', 1, [506, 508]],
])('%s struck by a goblin', (_name, gender, cries) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 401 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const goblin = await scene.spawnNpc('rs:goblin', { x: 3223, y: 3218 }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.appearance.gender = gender;
        me.skills.setLevel('hitpoints', 2000);
        turnOn(goblin as Npc, me);
        seen = (await time.advance(40)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cries out on every hit that does damage, and not on one that does none', () => {
        const hits = seen.filter(o => o.type === 'self.hit');
        const landed = hits.filter(o => Number(o.damage) > 0);
        expect(landed.length).toBeGreaterThan(0);
        expect(hits.length).toBeGreaterThan(landed.length);
        const heard = seen.filter(o => o.type === 'message.PlaySound' && cries.includes(Number(o.soundId)));
        expect(heard.length).toBe(landed.length);
        expect(heard.every(o => Number(o.delay) === 20)).toBe(true);
        expect(heard.map(o => o.tick)).toEqual(landed.map(o => o.tick));
    });
});
