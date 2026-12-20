import { activeWorld } from '@engine/world';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Kalphite Hive and Lair (LC 377 area_kalphite, the OSRS wiki's stats): peopled as LC 377's map has them; each
 * kind fights back with its mandibles or its claws and its own sound; the soldiers go for a weak player unprovoked and
 * poison them; the Hive's workers leave a player be.
 */
const AT = { x: 3222, y: 3218 };

describe('the Kalphite Hive and Lair', () => {
    let scene: Scene;
    let counts: Record<string, number>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 499 });
        scene.placePlayer({ at: AT });
        await scene.begin();
        counts = {};
        for (const npc of activeWorld.npcList) {
            if (npc?.exists && npc.key.startsWith('rs:kalphite')) {
                const where = `${npc.key}@${npc.position.level}`;
                counts[where] = (counts[where] ?? 0) + 1;
            }
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('holds its workers, soldiers and guardians', () => {
        expect(counts).toEqual({
            'rs:kalphite_worker@2': 13,
            'rs:kalphite_soldier@2': 7,
            'rs:kalphite_guardian@2': 2,
            'rs:kalphite_guardian:1157@0': 2,
        });
    });
});

describe.each([
    ['a worker', 'rs:kalphite_worker', 'Kalphite Worker', 571],
    ['a soldier', 'rs:kalphite_soldier', 'Kalphite Soldier', 567],
    ['a guardian', 'rs:kalphite_guardian', 'Kalphite Guardian', 560],
])('%s struck', (_name, key, name, sound) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 503 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 2, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        seen = (await time.advance(20)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights back with its mandibles or its claws, and its own sound', () => {
        expect(seen.some(o => o.type === 'npc.animation' && [1184, 1185].includes(Number(o.animation)))).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === sound)).toBe(true);
    });
});

describe('a soldier beside a weak player', () => {
    let scene: Scene;
    let poison: number;
    let struck: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 509 });
        scene.placePlayer({ at: AT, skills: { defence: 1 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:kalphite_soldier', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const seen = (await time.advance(40)).observations;
        struck = seen.some(o => o.type === 'self.hit' && Number(o.damage) > 0);
        poison = scene.truth().player.combat.poison;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('attacks unprovoked and poisons', () => {
        expect(struck).toBe(true);
        expect(poison).toBeGreaterThan(0);
    });
});

describe('a Hive worker beside a weak player', () => {
    let scene: Scene;
    let struck: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 521 });
        scene.placePlayer({ at: AT, skills: { defence: 1 } });
        await scene.spawnNpc('rs:kalphite_worker', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        struck = (await time.advance(20)).observations.some(o => o.type === 'self.hit');
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves them be', () => {
        expect(struck).toBe(false);
    });
});
