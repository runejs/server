import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { retreat } from '@plugins/combat/core/retreat';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * One that runs from a player while others go about beside it: whoever steps onto a corner of its way in the very tick it sets off, ahead
 * of it in the tick's order, is gone round in that same tick (Lost City 377, Npc.turn; a ram so in OSRS recording 1718, t2393).
 */
describe('a runaway with somebody stepping into its way', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const RUNS_FROM = { x: PLAYER.x + 2, y: PLAYER.y };
    const RUNS_AT_MOST = 10;

    let scene: Scene;
    let time: Lockstep;
    let other: Npc;
    let runaway: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 52 });
        scene.placePlayer({ at: PLAYER });
        // The one numbered first moves first
        other = await scene.spawnNpc('rs:chicken', { x: RUNS_FROM.x, y: RUNS_FROM.y - 2 });
        runaway = await scene.spawnNpc('rs:chicken', RUNS_FROM);
        ({ time } = await scene.begin());
        for (const npc of [other, runaway]) {
            npc.haltRandomMovement();
            npc.walkingQueue.clear();
        }
        other.teleport(new Position(RUNS_FROM.x, RUNS_FROM.y - 2));
        runaway.teleport(new Position(RUNS_FROM.x, RUNS_FROM.y));
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('goes straight where the diagonal has just been shut, and loses no tick', async () => {
        const player = scene.world.findPlayer(scene.username)!;
        const at = ({ position: { x, y } }: Npc) => [x - RUNS_FROM.x, y - RUNS_FROM.y];
        expect([at(other), at(runaway), other.worldIndex < runaway.worldIndex]).toEqual([[0, -2], [0, 0], true]);
        other.walkingQueue.valid = true;
        other.walkingQueue.add(RUNS_FROM.x, RUNS_FROM.y - 1);
        void retreat(runaway, player, RUNS_AT_MOST);
        await time.advance(1);
        expect([at(other), at(runaway)]).toEqual([
            [0, -1],
            [1, 0],
        ]);
        await time.advance(1);
        expect(at(runaway)).toEqual([2, -1]);
    });
});
