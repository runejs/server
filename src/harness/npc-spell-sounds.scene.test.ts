import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * An NPC's own spell sounds as it lands, not as it is cast (combat/core/strategies/npc.ts; recorded for Steelwill, and Lost
 * City 377's npc_spell_success): the skeleton mage's rot (205) carries the flight's cycles as its delay.
 */
const AT = { x: 3222, y: 3218 };
const CAST = 717;
const ROT = 205;

describe('a skeleton mage casting at a player four tiles off', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 701 });
        scene.placePlayer({
            at: AT,
            skills: { hitpoints: 99, attack: 60, strength: 60, defence: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        const mage = (await scene.spawnNpc('rs:skeleton_mage', { x: AT.x + 2, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        turnOn(mage, me);
        seen = [];
        // It casts one time in four, and may splash
        for (let i = 0; i < 60 && !seen.some(o => o.type === 'message.PlaySound' && o.soundId === ROT); i++) {
            // Each cast needs the stats its last one lowered back
            for (const skill of ['attack', 'strength', 'defence'] as const) me.skills.setLevel(skill, 60);
            seen.push(...(await time.advance(5)).observations);
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the rot heard as it lands', () => {
        const rot = seen.find(o => o.type === 'message.PlaySound' && o.soundId === ROT)!;
        expect(rot).toBeDefined();
        expect(seen.some(o => o.type === 'npc.animation' && Number(o.animation) === CAST && o.tick === rot.tick)).toBe(true);
        // At least the 46 cycles its flight takes before any distance
        expect(Number(rot.delay)).toBeGreaterThanOrEqual(46);
    });
});

/** Karil's crossbow is heard five tiles around him, not by his target alone (recorded, 271 shots of 271). */
describe('Karil shooting at a player four tiles off', () => {
    const SHOT = 2695;
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 787 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 60 }, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(AT);
        const karil = (await scene.spawnNpc('rs:karil_the_tainted', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        turnOn(karil, me);
        seen = (await time.advance(12)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sounds from his own tile, for everyone within five', () => {
        const shots = seen.filter(o => o.type === 'message.PlaySoundAtPosition' && o.soundId === SHOT);
        expect(shots.length).toBeGreaterThan(0);
        expect(new Set(shots.map(o => o.radius))).toEqual(new Set([5]));
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === SHOT)).toBe(false);
    });
});

/** A battle mage's god spell, hit and missed, as OSRS records the Mage Arena's (3344 t4258, t4192, t4824; 4155 t1869): heard at once, seen after 64 cycles. */
describe.each([
    ['Zamorak', 'rs:battle_mage_zamorak', { id: 78, height: 0 }, 1655, 1654],
    ['Saradomin', 'rs:battle_mage_saradomin', { id: 76, height: 128 }, 1659, 1656],
    ['Guthix', 'rs:battle_mage_guthix', { id: 77, height: 96 }, 1653, 1652],
])('a battle mage of %s', (_, key, impact, hits, misses) => {
    const SPLASH = { id: 85, height: 124 };
    let scene: Scene;
    /** Each spell on the player as told in its tick: the graphic with the sounds of the gods. */
    const spells = new Set<string>();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1654 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 60, magic: 60 }, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(AT);
        const mage = (await scene.spawnNpc(key, { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        turnOn(mage, me);
        for (let tick = 0; tick < 400 && spells.size < 2; tick++) {
            me.skills.setHitpoints(99);
            const { observations } = await time.advance(1);
            const heard = observations.filter(
                ({ type, soundId }) => type === 'message.PlaySound' && [227, hits, misses].includes(Number(soundId)),
            );
            for (const { id, height, delay } of observations.filter(({ type }) => type === 'self.graphic')) {
                spells.add(JSON.stringify([{ id, height }, delay, heard.map(sound => [sound.soundId, sound.delay])]));
            }
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is heard as it casts, a miss with its god's own sound", () => {
        expect(spells).toEqual(new Set([JSON.stringify([impact, 64, [[hits, 0]]]), JSON.stringify([SPLASH, 64, [[misses, 0]]])]));
    });
});
