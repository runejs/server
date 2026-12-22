import type { Npc } from '@engine/world/actor/npc';
import { WANDER_HOME_TICKS } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { Scene } from './scene';

/**
 * Wandering, as 2004Scape's wanderMode has it: a one-in-eight chance a tick of setting off for a random tile within
 * the wander radius of the NPC's spawn, walked a naive step at a time, and an NPC that has gone 500 wandering ticks
 * without a step, off its spawn, put back on it. A goblin with a radius of two on open ground in Falador's park, a
 * player standing by to witness it, is put eight tiles from its spawn: it walks back and wanders round its spawn
 * from then on. It used to roll tiles near where it stood, so one led out beyond its radius never came back. Then
 * it is penned among trees on a tile off its spawn, where only the 500 ticks bring it home.
 */
describe('a wandering goblin', () => {
    const TREE = 1276;
    const SPAWN = { x: 2965, y: 3380 };
    const RADIUS = 2;
    const AWAY = { x: SPAWN.x + 8, y: SPAWN.y };
    const PEN = { x: SPAWN.x - 4, y: SPAWN.y + 4 };

    let scene: Scene;
    let goblin: Npc;
    let ticksToReturn = -1;
    let strayedAfterReturning = false;
    let steps = 0;
    let wanderTicks = 0;
    let penned = { x: 0, y: 0 };
    let ticksPenned = 0;
    let left = { x: 0, y: 0 };

    const within = (at: { x: number; y: number }) => Math.max(Math.abs(at.x - SPAWN.x), Math.abs(at.y - SPAWN.y)) <= RADIUS;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 50 });
        scene.placePlayer({ at: { x: SPAWN.x, y: SPAWN.y - 6, level: 0 } });
        const { time } = await scene.begin();
        goblin = await scene.world.spawnNpc('rs:goblin', new Position(SPAWN.x, SPAWN.y, 0), 'SOUTH', RADIUS);
        await time.advance(2);

        goblin.teleport(new Position(AWAY.x, AWAY.y, 0));
        for (let tick = 1; tick <= 200; tick++) {
            await time.advance(1);
            if (within(goblin.position)) {
                ticksToReturn = tick;
                break;
            }
        }
        // Wandering round its spawn from then on
        let last = goblin.position.copy();
        for (let tick = 0; tick < 400; tick++) {
            await time.advance(1);
            strayedAfterReturning ||= !within(goblin.position);
            if (!goblin.position.equals(last)) {
                steps++;
            }
            wanderTicks++;
            last = goblin.position.copy();
        }

        // Penned on a tile of its own, off its spawn: trees on the eight tiles round it
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx !== 0 || dy !== 0) {
                    scene.world.globalInstance.spawnGameObject({
                        objectId: TREE,
                        x: PEN.x + dx,
                        y: PEN.y + dy,
                        level: 0,
                        type: 10,
                        orientation: 0,
                    } as LandscapeObject);
                }
            }
        }
        goblin.teleport(new Position(PEN.x, PEN.y, 0));
        await time.advance(1);
        penned = { x: goblin.position.x, y: goblin.position.y };
        // Looked at on the very tick it leaves the pen: once home it is free to wander off again
        for (
            ticksPenned = 1;
            ticksPenned < 2 * WANDER_HOME_TICKS && goblin.position.x === PEN.x && goblin.position.y === PEN.y;
            ticksPenned++
        ) {
            await time.advance(1);
        }
        left = { x: goblin.position.x, y: goblin.position.y };
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks back from eight tiles away to within its radius of its spawn', () => {
        expect(ticksToReturn).toBeGreaterThan(0);
    });

    it('wanders round its spawn and never strays out of its radius', () => {
        expect(strayedAfterReturning).toBe(false);
        // Steps on about a tick in three to a tick in eight: setting off one tick in eight, a walk of a step or more
        expect(steps / wanderTicks).toBeGreaterThan(0.05);
        expect(steps / wanderTicks).toBeLessThan(0.45);
    });

    it('is put back on its spawn once penned for 500 wandering ticks, and not before', () => {
        expect(penned).toEqual(PEN);
        expect(left).toEqual(SPAWN);
        // The first tick finds it moved to the pen; the 500 are counted from there
        expect(ticksPenned).toBe(WANDER_HOME_TICKS + 1);
    });
});
