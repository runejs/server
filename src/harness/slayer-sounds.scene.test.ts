import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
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

/**
 * A zygomite's spores fly (576, as recorded: plans/server/review/combat-slayer-monsters.md F27) with their own sound,
 * zygo_spore_cast_and_fire (1965), rather than appearing on the target.
 */
describe('a zygomite throwing its spores', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 421 });
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99, slayer: 99 }, settings: { autoRetaliateEnabled: false } });
        const zygomite = await scene.spawnNpc('rs:zygomite', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 2000);
        turnOn(zygomite as Npc, me);
        seen = (await time.advance(120)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('throws them as a projectile, with their sound', () => {
        const spores = seen.filter(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === 576);
        expect(spores.length).toBeGreaterThan(0);
        expect(seen.some(o => o.type === 'message.PlaySound' && Number(o.soundId) === 1965)).toBe(true);
    });
});

/** An aberrant specter's goo makes goo_hit (273) as it lands, by Jagex's name for it. */
describe("an aberrant specter's goo", () => {
    let scene: Scene;
    let heard: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 431 });
        scene.placePlayer({
            at: AT,
            skills: { defence: 1, magic: 1, hitpoints: 99, slayer: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        const specter = await scene.spawnNpc('rs:aberrant_specter', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 2000);
        turnOn(specter as Npc, me);
        heard = (await time.advance(24)).observations.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is heard as it lands', () => {
        expect(heard).toContain(273);
    });
});
