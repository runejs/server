import { readFileSync } from 'fs';
import { join } from 'path';
import { findNpc } from '@engine/config/config-handler';
import type { NpcSpawnConfiguration } from '@engine/config/npc-spawn-config';
import { ambientOf } from '@engine/world/actor/ambient/runner';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { WATCH_DISTANCE } from '@engine/world/world';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The world's NPCs from 2004scape (data/config/npc-spawns/2004scape, written by `npm run npcs:spawns-2004scape`):
 * every spawn of a few squares is in the world where its file puts it, and a player arriving sees them. NPCs far
 * from every player skip their turns (World.worldTick) and stand still, and take them again when one comes near;
 * a hurt one heals unwatched, and one killed unwatched comes back.
 */
describe("the world's NPCs from 2004scape", () => {
    const LUMBRIDGE = { x: 3222, y: 3218 };
    const SQUARES = [
        ['Lumbridge', '50_50'],
        ['Draynor', '48_50'],
        ['Varrock', '50_53'],
        ['Falador', '46_53'],
    ] as const;
    const spawnsOf = (square: string): NpcSpawnConfiguration[] =>
        JSON.parse(readFileSync(join('data', 'config', 'npc-spawns', '2004scape', `m${square}.json`), 'utf8'));
    const ON_WATER = new Set(['fishing spot', 'duck', 'swan', 'seagull', 'gull']);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const npcOf = (spawn: NpcSpawnConfiguration): Npc | undefined =>
        scene.world.npcList.find(
            npc =>
                !!npc &&
                npc.key === spawn.npc &&
                npc.initialPosition.x === spawn.spawn_x &&
                npc.initialPosition.y === spawn.spawn_y &&
                npc.initialPosition.level === (spawn.spawn_level ?? 0),
        );
    /** Far from Lumbridge, beyond any player's watch: a spawn of Falador's square that wanders. */
    const farSpawns = () =>
        spawnsOf('46_53').filter(
            spawn =>
                (spawn.spawn_level ?? 0) === 0 &&
                (spawn.movement_radius ?? 0) > 0 &&
                Math.max(Math.abs(spawn.spawn_x - LUMBRIDGE.x), Math.abs(spawn.spawn_y - LUMBRIDGE.y)) > WATCH_DISTANCE * 3,
        );

    beforeAll(async () => {
        // The whole world, as the server spawns it
        scene = await Scene.create({ seed: 71, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: LUMBRIDGE, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(SQUARES)('puts every spawn of %s (square %s) in the world, at home', (_, square) => {
        const spawns = spawnsOf(square);
        expect(spawns.length).toBeGreaterThan(0);
        expect(spawns.filter(spawn => !npcOf(spawn)).map(spawn => `${spawn.npc}@${spawn.spawn_x},${spawn.spawn_y}`)).toEqual([]);
        // The map's own NPCs, not placed by a script
        expect(spawns.every(spawn => !npcOf(spawn)!.scripted)).toBe(true);
    });

    it.each(SQUARES)('shows a player who comes to %s the NPCs there', async (_, square) => {
        const spawn = spawnsOf(square).find(
            spawn => (spawn.spawn_level ?? 0) === 0 && !ON_WATER.has((findNpc(spawn.npc).name ?? '').toLowerCase()),
        )!;
        self().teleport(new Position(spawn.spawn_x, spawn.spawn_y, 0));
        await time.advance(3);
        const seen = (await player.look()).entities.filter(entity => entity.type === 'npc').map(entity => entity.name);
        expect(seen).toContain(findNpc(spawn.npc).name);
    });

    it('lets an NPC far from every player skip its turns, standing still, and take them again when one comes', async () => {
        self().teleport(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0));
        await time.advance(3);
        // Not a background character: those act on the world's clock whether anyone is near or not (the Falador
        // guards), and which far NPC stands at home depends on every random roll made since the world started
        const far = farSpawns()
            .map(npcOf)
            .find(npc => npc && npc.position.equals(npc.initialPosition) && !ambientOf(npc))!;
        expect(far.paused).toBe(true);
        const before = far.position.copy();
        await time.advance(40);
        expect(far.paused).toBe(true);
        expect(far.position.equals(before)).toBe(true);

        self().teleport(new Position(far.position.x + 2, far.position.y, 0));
        await time.advance(1);
        expect(far.paused).toBe(false);
        // Its wandering, a step considered every tick, resumes: it leaves its tile within a few dozen ticks
        let moved = false;
        for (let tick = 0; tick < 120 && !moved; tick++) {
            await time.advance(1);
            moved = !far.position.equals(before);
        }
        expect(moved).toBe(true);
    }, 120_000);

    it('heals a hurt NPC while nobody is near, and brings back one killed unwatched', async () => {
        const { dealDamage } = await import('@plugins/combat/core/hits');
        const { hitpointsOf, maxHitpointsOf } = await import('@plugins/combat/core/combat-state');
        self().teleport(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0));
        await time.advance(3);
        const fighters = farSpawns()
            .map(npcOf)
            .filter((npc): npc is Npc => !!npc && !!findNpc(npc.key).combat && maxHitpointsOf(npc) >= 5);
        expect(fighters.length).toBeGreaterThanOrEqual(2);
        const [hurt, killed] = fighters;

        // A hazard's hit, with nobody near: it lands, and the timer heals it, a point a hundred ticks
        dealDamage(hurt, { damage: 2 });
        await time.advance(2);
        expect(hitpointsOf(hurt)).toBe(maxHitpointsOf(hurt) - 2);
        await time.advance(205);
        expect(hitpointsOf(hurt)).toBe(maxHitpointsOf(hurt));

        // One killed unwatched dies, and its respawn comes round as if anyone were looking
        const home = killed.initialPosition.copy();
        dealDamage(killed, { damage: maxHitpointsOf(killed) });
        let back: Npc | undefined;
        for (let tick = 0; tick < 200 && !back; tick++) {
            await time.advance(1);
            back = scene.world.npcList.find(npc => !!npc && npc !== killed && npc.key === killed.key && npc.initialPosition.equals(home));
        }
        expect(killed.exists).toBe(false);
        expect(back).toBeDefined();
    }, 300_000);
});
