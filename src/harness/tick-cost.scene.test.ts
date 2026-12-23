import { Position } from '@engine/world/position';
import { performance } from 'perf_hooks';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';

/**
 * What a busy tick costs the server: four hundred goblins wandering round a player in Lumbridge, and forty more that
 * set on them and chase, timed over 300 ticks of the world's own tick alone (not the client's). A measurement, not a
 * pass or fail: it runs only with RUNEJS_TICK_COST=1, prints the mean and the 95th percentile, and fails only on a
 * tick so slow that the game could not keep its 600 ms.
 */
const describeWhenAsked = describeNeeding('RUNEJS_TICK_COST');

describeWhenAsked('the cost of a busy tick', () => {
    const CENTRE = { x: 3222, y: 3218 };
    const TICKS = 300;

    let scene: Scene;
    const durations: number[] = [];

    beforeAll(async () => {
        // The whole world, as the server spawns it: thousands of NPCs across the map, most far from the player
        scene = await Scene.create({ seed: 52, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { ...CENTRE, level: 0 }, skills: { hitpoints: 99, defence: 99 } });
        const { time } = await scene.begin();
        const world = scene.world;

        for (let i = 0; i < 400; i++) {
            const x = CENTRE.x - 20 + (i % 40);
            const y = CENTRE.y - 20 + Math.floor(i / 40) * 4;
            await world.spawnNpc('rs:goblin', new Position(x, y, 0), 'SOUTH', 5);
        }
        const self = world.findPlayer(scene.username)!;
        const { npcStrategy } = await import('@plugins/combat/core/strategies/npc');
        const { startCombat } = await import('@plugins/combat/core/combat-loop');
        for (let i = 0; i < 40; i++) {
            const npc = await world.spawnNpc(
                'rs:goblin',
                new Position(CENTRE.x - 10 + (i % 20), CENTRE.y + 8 + Math.floor(i / 20), 0),
                'SOUTH',
                5,
            );
            startCombat(npc, self, npcStrategy(npc));
        }

        const tick = world.worldTick.bind(world);
        world.worldTick = async () => {
            const start = performance.now();
            await tick();
            durations.push(performance.now() - start);
        };
        await time.advance(TICKS);
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('reports the tick time', () => {
        const sorted = [...durations].sort((a, b) => a - b);
        const mean = durations.reduce((sum, d) => sum + d, 0) / durations.length;
        const p95 = sorted[Math.floor(sorted.length * 0.95)];
        console.log(
            `TICK-COST ticks=${durations.length} mean=${mean.toFixed(2)}ms p95=${p95.toFixed(2)}ms max=${sorted[sorted.length - 1].toFixed(2)}ms`,
        );
        expect(p95).toBeLessThan(600);
    });
});
