import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Slayer levels (slayer.plugin.ts): a banshee needs Slayer 15. Below it the player is told so (the recorded line, which
 * names no level) and cannot strike it; at it they fight.
 */
const AT = { x: 3222, y: 3218 };
const REFUSAL = 'You need a higher Slayer level to know how to wound this monster.';

describe.each([
    ['below the level', 1, false],
    ['at the level', 15, true],
])('a banshee, a player %s', (_name, slayer, fights) => {
    let scene: Scene;
    let seen: Observation[];
    let bansheeIndex: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 211 });
        scene.placePlayer({ at: AT, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60, slayer } });
        const banshee = await scene.spawnNpc('rs:banshee', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        bansheeIndex = banshee.worldIndex;
        const { player, time } = await scene.begin();
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Banshee')!;
        await player.click(target.ref, 'Attack');
        seen = (await time.advance(15)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(fights ? 'strikes it' : 'is told the level, and cannot strike it', () => {
        const said = seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        const struck = seen.filter(o => o.type === 'npc.hit' && o.index === bansheeIndex);
        if (fights) {
            expect(said).not.toContain(REFUSAL);
            expect(struck.length).toBeGreaterThan(0);
        } else {
            expect(said).toContain(REFUSAL);
            expect(struck).toEqual([]);
        }
    });
});

/**
 * A dust devil (Slayer 65) at a player without a face mask hits 16 every time and takes their Attack to nothing; with
 * the mask it hits as any dust devil, up to 8, and drains nothing.
 */
describe.each([
    ['without a face mask', false],
    ['with a face mask', true],
])('a dust devil, a player %s', (_name, masked) => {
    let scene: Scene;
    let struck: number[];
    let attack: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 223 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 60, strength: 1, defence: 60, hitpoints: 99, slayer: 65 },
            equipment: masked ? { head: { itemId: findItem('rs:face_mask')!.gameId, amount: 1 } } : {},
        });
        await scene.spawnNpc('rs:dust_devil', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const devil = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Dust devil')!;
        await player.click(devil.ref, 'Attack');
        const seen = (await time.advance(30)).observations;
        struck = seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage));
        attack = scene.truth().player.skills.attack.level;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(masked ? 'hits up to 8, and drains nothing' : 'hits 16 every time, and takes Attack to nothing', () => {
        expect(struck.length).toBeGreaterThan(3);
        if (masked) {
            expect(Math.max(...struck)).toBeLessThanOrEqual(8);
            expect(attack).toBe(60);
        } else {
            expect(new Set(struck)).toEqual(new Set([16]));
            expect(attack).toBe(0);
        }
    });
});

/**
 * An aberrant specter (Slayer 60) at a player without a nose peg: its goo takes four fifths of their Attack and two
 * fifths of their Defence the tick it is thrown (recorded); with the peg it drains nothing.
 */
describe.each([
    ['without a nose peg', false],
    ['with a nose peg', true],
])('an aberrant specter, a player %s', (_name, pegged) => {
    let scene: Scene;
    let levels: { attack: number; defence: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 227 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 60, strength: 60, defence: 60, hitpoints: 99, slayer: 60 },
            equipment: pegged ? { head: { itemId: findItem('rs:nose_peg')!.gameId, amount: 1 } } : {},
        });
        const { time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        // Spawned once the scene is watching: it throws the tick it finds the player, and the first goo must be seen
        await scene.world.spawnNpc('rs:aberrant_specter', new Position(AT.x + 1, AT.y, 0), 'WEST', 0, null, { respawn: false });
        // Its first goo
        await time.until({ observation: 'npc.animation', where: { animation: 1507 }, maxTicks: 30 });
        await time.advance(1);
        const { skills } = scene.truth().player;
        levels = { attack: skills.attack.level, defence: skills.defence.level };
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(pegged ? 'drains nothing' : 'takes four fifths of Attack and two fifths of Defence', () => {
        expect(levels).toEqual(pegged ? { attack: 60, defence: 60 } : { attack: 12, defence: 36 });
    });
});
