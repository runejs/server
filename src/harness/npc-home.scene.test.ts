import { findNpc } from '@engine/config/config-handler';
import { NpcSpawn } from '@engine/config/npc-spawn-config';
import * as rng from '@engine/util/rng';
import { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * One of the game's own NPCs with no wander radius, drawn off its spawn by a fight, walks back to it once the fight
 * is over, as 2004Scape's wanderMode rolls a radius of nought: its spawn. An NPC a script placed stays where it is
 * left, as a quest's or a cutscene's must. Goblins in a clear strip of Falador's park set on the player, follow them
 * a few tiles north, and let go when the player runs beyond their leash.
 */
describe('an NPC with no wander radius, after a fight', () => {
    const SPAWN = new Position(2964, 3376, 0);
    const NEAR = { x: 2964, y: 3379 };
    // Beyond its leash, still near enough to see it (a wandering NPC with nobody within twelve tiles stands still)
    const AWAY = { x: 2964, y: 3386 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let mapGoblinHome = false;
    let mapGoblinLeftItsSpawn = false;
    let scriptedGoblinLetGoAt = { x: 0, y: 0 };
    let scriptedGoblinAfter = { x: 0, y: 0 };

    const self = () => scene.world.findPlayer(scene.username)!;

    /** Sets the goblin on the player near its spawn, then runs the player off beyond its leash. */
    const drawOffAndLeave = async (goblin: Npc): Promise<void> => {
        self().teleport(new Position(NEAR.x, NEAR.y, 0));
        await time.advance(2);
        startCombat(goblin, self(), npcStrategy(goblin));
        await time.advance(4);
        await player.walkTo(AWAY.x, AWAY.y);
        for (let tick = 0; tick < 20 && goblin.interaction.active; tick++) {
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 55 });
        scene.placePlayer({
            at: { ...NEAR, level: 0 },
            skills: { hitpoints: 99, defence: 99 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());

        // As the game's map spawns its NPCs
        const mapGoblin = new Npc(findNpc('rs:goblin'), new NpcSpawn('rs:goblin', SPAWN.copy(), 0, 'NORTH'));
        await scene.world.registerNpc(mapGoblin);
        await drawOffAndLeave(mapGoblin);
        mapGoblinLeftItsSpawn = !mapGoblin.position.equals(SPAWN);
        for (let tick = 0; tick < 60 && !mapGoblinHome; tick++) {
            await time.advance(1);
            mapGoblinHome = mapGoblin.position.equals(SPAWN);
        }
        mapGoblin.despawn();

        // As a script places one
        const scriptedGoblin = await scene.world.spawnNpc('rs:goblin', SPAWN.copy(), 'NORTH', 0);
        await drawOffAndLeave(scriptedGoblin);
        scriptedGoblinLetGoAt = { x: scriptedGoblin.position.x, y: scriptedGoblin.position.y };
        await time.advance(60);
        scriptedGoblinAfter = { x: scriptedGoblin.position.x, y: scriptedGoblin.position.y };
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("walks one of the game's own back to its spawn", () => {
        expect(mapGoblinLeftItsSpawn).toBe(true);
        expect(mapGoblinHome).toBe(true);
    });

    it('leaves one a script placed where it let go', () => {
        expect(scriptedGoblinLetGoAt).not.toEqual({ x: SPAWN.x, y: SPAWN.y });
        expect(scriptedGoblinAfter).toEqual(scriptedGoblinLetGoAt);
    });

    it('sets off the way it was sent, though the chance to choose anew comes before its first step', async () => {
        const goblin = await scene.world.spawnNpc('rs:goblin', SPAWN.copy(), 'NORTH', 3, null, { respawn: false });
        await time.advance(1);
        goblin.teleport(SPAWN.copy());
        const dice = jest.spyOn(rng, 'random').mockReturnValue(1);
        goblin.wanderOff();
        // The lowest roll of all: it would choose the opposite corner
        dice.mockReturnValue(0);
        for (let tick = 0; tick < 5 && goblin.position.equals(SPAWN); tick++) {
            await time.advance(1);
        }
        dice.mockRestore();
        expect([goblin.position.x, goblin.position.y]).toEqual([SPAWN.x + 1, SPAWN.y + 1]);
        goblin.despawn();
    });
});
