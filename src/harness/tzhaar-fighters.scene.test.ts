import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The TzHaar's fighters (minigames/tzhaar/fighters.plugin.ts and their configs): each fights back with its own attack; a
 * Tz-Kih's blow takes 1 Prayer; a Tz-Kek deals 1 back to who hurts it by hand, and falls in two small ones two ticks after its
 * death begins; a Yt-MejKot under half its hitpoints heals itself 10.
 */
// In the Fight Caves themselves, which are multi-way (combat-areas.json): two small Tz-Keks may both set upon a player
const AT = { x: 2398, y: 5088 };

describe.each([
    ['a Tz-Kih', 'rs:tz_kih', 'Tz-Kih', 2621],
    ['a Tz-Kek', 'rs:tz_kek', 'Tz-Kek', 2625],
    ['a small Tz-Kek', 'rs:tz_kek:2738', 'Tz-Kek', 2625],
    ['a Yt-MejKot', 'rs:yt_mejkot', 'Yt-MejKot', 2637],
    ['a Yt-HurKot', 'rs:yt_hurkot', 'Yt-HurKot', 2637],
])('%s', (_name, key, name, attack) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 359 });
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        seen = (await time.until({ observation: 'npc.animation', where: { animation: attack }, maxTicks: 30 })).observations;
        seen.push(...(await time.advance(4)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights back with its own attack, and it lands', () => {
        expect(seen.some(o => o.type === 'npc.animation' && o.animation === attack)).toBe(true);
        expect(seen.some(o => o.type === 'self.hit')).toBe(true);
    });
});

describe("a Tz-Kih's blows", () => {
    it('take 1 Prayer each, whatever they hit', async () => {
        const scene = await Scene.create({ seed: 367 });
        try {
            scene.placePlayer({ at: AT, skills: { defence: 1, prayer: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
            // Out of its hunting range, so that its first blow comes after the scene starts watching
            const kih = await scene.spawnNpc('rs:tz_kih', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
            const { time } = await scene.begin();
            const self = scene.world.findPlayer(scene.username)!;
            self.skills.setLevel('hitpoints', 2000);
            turnOn(kih as Npc, self);
            const struck = (await time.advance(60)).observations
                .filter(({ type }) => type === 'self.hit')
                .map(({ damage }) => Number(damage));
            expect(struck.length).toBeGreaterThan(8);
            expect(Math.max(...struck)).toBeGreaterThan(1);
            expect(self.skills.prayer.level).toBe(99 - struck.length);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
});

describe('a Tz-Kek', () => {
    it.each([
        ['by hand', { main_hand: 1333 }, true],
        ['from afar', { main_hand: 861, quiver: { itemId: 892, amount: 200 } }, false],
    ])(
        'hurt %s',
        async (_how, equipment, burns) => {
            const scene = await Scene.create({ seed: 371 });
            try {
                const all = { attack: 99, strength: 99, defence: 99, ranged: 99, hitpoints: 99 };
                scene.placePlayer({ at: AT, skills: all, equipment });
                const kek = (await scene.spawnNpc('rs:tz_kek', { x: AT.x + (burns ? 1 : 3), y: AT.y }, 'WEST', { respawn: false })) as Npc;
                const { player, time } = await scene.begin();
                const self = scene.world.findPlayer(scene.username)!;
                self.skills.setLevel('hitpoints', 2000);
                setHitpoints(kek, 5000);
                // It strikes nobody meanwhile, so that every point the player loses is its burning
                combatStateOf(kek).nextAttackTick = Number.POSITIVE_INFINITY;
                await player.click(`npc:${kek.worldIndex}`, 'Attack');
                const seen = (await time.advance(40)).observations;
                const hurt = seen.filter(({ type, index, damage }) => type === 'npc.hit' && index === kek.worldIndex && Number(damage) > 0);
                const burnt = seen.filter(({ type }) => type === 'self.hit');
                expect(hurt.length).toBeGreaterThan(4);
                expect(burnt.every(({ damage }) => Number(damage) === 1)).toBe(true);
                // Each a tick after its blow; the last blow's may still be to come
                const due = burns ? hurt.map(({ tick }) => Number(tick) + 1) : [];
                const came = burnt.map(({ tick }) => Number(tick));
                expect(came).toEqual(due.slice(0, came.length));
                expect(due.length - came.length).toBeLessThanOrEqual(1);
            } finally {
                await scene.destroy();
            }
        },
        240_000,
    );
});

describe('a Tz-Kek killed', () => {
    let scene: Scene;
    let died: number;
    let split: number | null;
    let smalls: { key: string; position: { x: number; y: number }; target: string | null }[];
    const KEK = { x: AT.x + 1, y: AT.y };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 373 });
        scene.placePlayer({ at: AT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        const kek = await scene.spawnNpc('rs:tz_kek', KEK, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        setHitpoints(kek as Npc, 1);
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Tz-Kek')!;
        await player.click(target.ref, 'Attack');
        const death = await time.until({ observation: 'npc.animation', where: { animation: 2627 }, maxTicks: 30 });
        died = death.observations.find(o => o.type === 'npc.animation' && o.animation === 2627)!.tick;
        split = null;
        for (let tick = 0; tick < 6 && split === null; tick++) {
            const step = await time.advance(1);
            if (scene.truth().npcs.some(n => n.key === 'rs:tz_kek:2738')) split = step.tick;
        }
        await time.advance(2);
        smalls = scene
            .truth()
            .npcs.filter(n => n.key === 'rs:tz_kek:2738')
            .map(n => ({ key: n.key, position: n.position, target: n.target }));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('falls in two small Tz-Keks two ticks after its death begins, beside where it stood, which fight on', () => {
        expect(split! - died).toBe(2);
        expect(smalls).toHaveLength(2);
        for (const small of smalls) {
            // On or beside its 2x2 footprint
            expect(small.position.x).toBeGreaterThanOrEqual(KEK.x - 1);
            expect(small.position.x).toBeLessThanOrEqual(KEK.x + 2);
            expect(small.position.y).toBeGreaterThanOrEqual(KEK.y - 1);
            expect(small.position.y).toBeLessThanOrEqual(KEK.y + 2);
            expect(small.target).toBe(scene.username);
        }
    });
});

describe('a Yt-MejKot under half its hitpoints', () => {
    let scene: Scene;
    let before: number;
    let after: number;
    let healed: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 379 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const mejkot = await scene.spawnNpc('rs:yt_mejkot', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        setHitpoints(mejkot as Npc, 20);
        before = 20;
        turnOn(mejkot as Npc, scene.world.findPlayer(scene.username)!);
        healed = (await time.until({ observation: 'npc.animation', where: { animation: 2639 }, maxTicks: 20 })).matched;
        after = scene.truth().npcs.find(n => n.key === 'rs:yt_mejkot')!.hitpoints;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('heals itself 10, on its third turn', () => {
        expect(healed).toBe(true);
        expect(after).toBe(before + 10);
    });
});
