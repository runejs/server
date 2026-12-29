import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An NPC a script sends somewhere once, with another standing in its way: it waits before that one and goes on when it has gone, where its
 * walk used to end for good (Lost City 377, PathingEntity.validateAndAdvanceStep; so did 790 of 1,420 held up in OSRS recordings, in the very next tick).
 */
describe('an NPC sent somewhere, held up on its way', () => {
    const PLAYER = { x: 3222, y: 3220 };
    const SETS_OUT = { x: 3222, y: 3218 };
    const GOES_TO = 4;
    const STANDS_AT = 2;

    let scene: Scene;
    let time: Lockstep;
    let walker: Npc;
    let other: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        scene.placePlayer({ at: PLAYER });
        walker = await scene.spawnNpc('rs:chicken', SETS_OUT);
        other = await scene.spawnNpc('rs:chicken', { x: SETS_OUT.x + STANDS_AT, y: SETS_OUT.y });
        ({ time } = await scene.begin());
        for (const [npc, along] of [
            [walker, 0],
            [other, STANDS_AT],
        ] as const) {
            npc.haltRandomMovement();
            npc.teleport(new Position(SETS_OUT.x + along, SETS_OUT.y));
        }
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const along = (npc: Npc): number[] => [npc.position.x - SETS_OUT.x, npc.position.y - SETS_OUT.y];

    it('waits before whoever stands there', async () => {
        walker.pathfinding.walkTo(new Position(SETS_OUT.x + GOES_TO, SETS_OUT.y), {});
        const stood: number[][] = [];
        for (let tick = 0; tick < 5; tick++) {
            await time.advance(1);
            stood.push(along(walker));
        }
        expect(stood).toEqual(Array.from({ length: 5 }, () => [1, 0]));
        expect(walker.walkingQueue.heldUp).toBe(true);
    });

    it('goes on to where it was sent, unasked, once they have gone', async () => {
        other.teleport(new Position(SETS_OUT.x + STANDS_AT, SETS_OUT.y - 2));
        await time.advance(GOES_TO);
        expect(along(walker)).toEqual([GOES_TO, 0]);
        expect([walker.walkingQueue.heldUp, walker.walkingQueue.moving()]).toEqual([false, false]);
    });

    it('goes round somebody on a slant of its planned route, and on to the end', async () => {
        // Open floor, and no shorter way over it than three slanting steps
        const from = { x: 3222, y: 3216 };
        const slant = [1, 2, 3].map(n => ({ x: from.x + n, y: from.y - n }));
        const [first, , end] = slant;
        walker.teleport(new Position(from.x, from.y));
        other.teleport(new Position(first.x, first.y));
        await time.advance(1);
        const route = walker.pathfinding.search(16).to((x, y) => x === end.x && y === end.y);
        expect(route).toEqual(slant);
        walker.pathfinding.follow(route);
        const way: { x: number; y: number }[] = [];
        for (let tick = 0; tick < 5; tick++) {
            await time.advance(1);
            way.push({ x: walker.position.x, y: walker.position.y });
        }
        expect(way[0]).toEqual({ x: from.x + 1, y: from.y });
        expect(way).not.toContainEqual(first);
        expect(way.at(-1)).toEqual(end);
    });
});
