import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * What the operator's live test saw wrong with an iron dragon and a thrower troll, read from what the client is told.
 */
const AT = { x: 3222, y: 3218 };

const fight = async (
    key: string,
    at: { x: number; y: number },
    ticks: number,
): Promise<{ scene: Scene; seen: Observation[]; npcIndex: number }> => {
    const scene = await Scene.create({ seed: 199 });
    scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
    const npc = await scene.spawnNpc(key, at, 'WEST', { respawn: false });
    const { time } = await scene.begin();
    scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
    return { scene, seen: (await time.advance(ticks)).observations, npcIndex: npc.worldIndex };
};

/**
 * An iron dragon (four tiles across) breathing from five tiles off: the fire leaves from its centre, the tile a
 * size-4 NPC's projectiles leave from in OSRS (2004scape has no metal dragons), not its south-west corner; and every
 * turn it plays one animation, a far breath never with a bite.
 */
describe('an iron dragon breathing from afar', () => {
    let scene: Scene;
    let seen: Observation[];
    let index: number;
    const DRAGON = { x: AT.x + 5, y: AT.y };

    beforeAll(async () => {
        ({ scene, seen, npcIndex: index } = await fight('rs:iron_dragon', DRAGON, 40));
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('launches its fire from its centre to the player', () => {
        const fire = seen.filter(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === 54);
        expect(fire.length).toBeGreaterThan(0);
        // From the centre (one tile in from the south-west each way) to the player
        const centre = { x: DRAGON.x + 1, y: DRAGON.y + 1 };
        for (const projectile of fire) {
            expect([Number(projectile.endX), Number(projectile.endY)]).toEqual([AT.x - centre.x, AT.y - centre.y]);
        }
    });

    it('plays one animation a turn', () => {
        const byTick = new Map<number, number[]>();
        for (const o of seen.filter(o => o.type === 'npc.animation' && o.index === index)) {
            byTick.set(Number(o.tick), [...(byTick.get(Number(o.tick)) ?? []), Number(o.animation)]);
        }
        expect(byTick.size).toBeGreaterThan(3);
        expect([...byTick.values()].filter(animations => animations.length > 1)).toEqual([]);
    });
});

/**
 * A thrower troll on open ground: set upon beside it (it is aggressive only within a tile), the player steps three tiles
 * off, and its rocks fly from the troll's own tile to them, from the captured height (37, so 148 in the client's units),
 * not hanging up and to the side.
 */
describe('a thrower troll on open ground', () => {
    let scene: Scene;
    let rocks: Observation[];
    const TROLL = { x: AT.x + 1, y: AT.y };
    const AWAY = { x: AT.x - 3, y: AT.y };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 199 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:thrower_troll', TROLL, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('hitpoints', 2000);
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        me.teleport(new Position(AWAY.x, AWAY.y));
        await time.advance(2);
        rocks = (await time.advance(20)).observations.filter(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === 276);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('throws from its tile at the player', () => {
        expect(rocks.length).toBeGreaterThan(0);
        for (const rock of rocks) {
            expect([Number(rock.endX), Number(rock.endY)]).toEqual([AWAY.x - TROLL.x, AWAY.y - TROLL.y]);
            expect(Number(rock.startHeight)).toBe(37 * 4);
        }
    });
});

/**
 * The gnome troops 479/480 shoot (LC 377 has them shooting, the same ids; ours struck with a melee blow from six tiles):
 * the bow 190, and the captured gnome arrow (9) with its launch sound, struck first from four tiles off.
 */
describe('a gnome troop (479)', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 307 });
        const AT = { x: 3222, y: 3218 };
        scene.placePlayer({ at: AT, skills: { defence: 1, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:gnome_troop', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        // Let the camera come to rest behind the player: on a busy machine the first tick may draw before it has
        await time.advance(2);
        const troop = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Gnome troop')!;
        await player.click(troop.ref, 'Attack');
        seen = (await time.until({ observation: 'message.CreateProjectile', where: {}, maxTicks: 30 })).observations;
        seen.push(...(await time.advance(4)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('shoots its arrow, as the other gnomes do', () => {
        expect(seen.some(o => o.type === 'npc.animation' && o.animation === 190)).toBe(true);
        expect(seen.some(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === 9)).toBe(true);
        expect(seen.some(o => /PlaySound/.test(o.type) && o.soundId === 2693)).toBe(true);
    });
});
