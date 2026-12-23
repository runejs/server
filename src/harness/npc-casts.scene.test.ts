import type { Npc } from '@engine/world/actor/npc';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

const AT = { x: 3222, y: 3218 };

const setUpon = async (key: string, away: number, ticks: number): Promise<Observation[]> => {
    const scene = await Scene.create({ seed: 463 });
    scene.placePlayer({ at: AT, skills: { defence: 1, magic: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
    const npc = await scene.spawnNpc(key, { x: AT.x + away, y: AT.y }, 'WEST', { respawn: false });
    const { time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    me.skills.setLevel('hitpoints', 5000);
    turnOn(npc as Npc, me);
    const { observations } = await time.advance(ticks);
    await scene.destroy();
    return observations;
};

/** Recorded (OSRS 1672): the player blocks as Ahrim's spell comes in, whether it lands or splashes. */
describe('Ahrim casting at a player', () => {
    it('has them block', async () => {
        const seen = await setUpon('rs:ahrim_the_blighted', 4, 24);
        const casts = seen.filter(o => o.type === 'npc.animation' && o.animation === 1167).length;
        expect(casts).toBeGreaterThan(0);
        expect(seen.filter(o => o.type === 'self.animation' && o.id === 424).length).toBeGreaterThanOrEqual(casts - 1);
    }, 240_000);
});

/** A spell that fails splashes as high on the player as one that lands: recorded of Ahrim 196 times. */
describe("Ahrim's spells on a player hard to hit", () => {
    const SPLASH = 85;

    it('splash at the height of a hit', async () => {
        const scene = await Scene.create({ seed: 469 });
        scene.placePlayer({ at: AT, skills: { defence: 99, magic: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const ahrim = await scene.spawnNpc('rs:ahrim_the_blighted', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 5000);
        const graphics = jest.spyOn(me, 'playGraphics');
        const splashes = () =>
            graphics.mock.calls.flatMap(([graphic]) => (typeof graphic === 'object' && graphic.id === SPLASH ? [graphic.height] : []));
        turnOn(ahrim as Npc, me);
        for (let tick = 0; tick < 200 && splashes().length < 2; tick++) {
            await time.advance(1);
        }
        await scene.destroy();
        expect(splashes()).toEqual([124, 124]);
    }, 240_000);
});

/** Each heard as recorded with its own sequence. */
describe.each([
    ["an aberrant specter's goo", 'rs:aberrant_specter', 1507, 272],
    ["Dagannoth Prime's wave", 'rs:dagannoth_prime', 2854, 213],
    ["Dagannoth Supreme's spine", 'rs:dagannoth_supreme', 2855, 1624],
])('%s', (_name, key, animation, sound) => {
    it('is heard as it is cast', async () => {
        const seen = await setUpon(key, 5, 16);
        const casts = seen.filter(o => o.type === 'npc.animation' && o.animation === animation);
        expect(casts.length).toBeGreaterThan(0);
        for (const { tick } of casts) {
            expect(seen.some(o => /Sound/.test(o.type) && Number(o.soundId) === sound && o.tick === tick)).toBe(true);
        }
    }, 240_000);
});

/** A bloodworm (level 52) goes for a player of any level (the OSRS wiki), where others leave one over twice their level. */
describe('a bloodworm beside a player of level 126', () => {
    it('sets upon them', async () => {
        const scene = await Scene.create({ seed: 467 });
        const all = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
        scene.placePlayer({ at: AT, skills: all, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:bloodworm', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        await time.advance(10);
        const target = scene.truth().npcs.find(n => n.key === 'rs:bloodworm')!.target;
        await scene.destroy();
        expect(target).toBe(scene.username);
    }, 240_000);
});
