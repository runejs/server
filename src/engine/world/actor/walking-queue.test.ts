import type { Actor } from '@engine/world/actor/actor';
import { WalkingQueue } from '@engine/world/actor/walking-queue';
import { Position } from '@engine/world/position';

jest.mock('@engine/world', () => ({
    activeWorld: { chunkManager: { getChunkForWorldPosition: () => ({ equals: () => true }) } },
}));

/**
 * An NPC on open ground with a wall across x 3202: nothing steps onto that column.
 */
function createWalker() {
    const WALL_X = 3202;
    const actor = {
        type: 'npc',
        position: new Position(3200, 3200, 0),
        metadata: {},
        delayManager: { isDelayed: () => false },
        isFrozen: () => false,
        pathfinding: {
            canMoveTo: (_from: Position, to: Position) => to.x !== WALL_X,
            canStep: (_from: Position, to: Position) => to.x !== WALL_X,
        },
    } as unknown as Actor & { position: Position };
    const queue = new WalkingQueue(actor);
    Object.assign(actor, { walkingQueue: queue });

    /** A walk as the walk packet starts one: a fresh queue, then each waypoint. */
    const walk = (...waypoints: [number, number][]): void => {
        queue.clear();
        queue.valid = true;
        for (const [x, y] of waypoints) {
            queue.add(x, y);
        }
    };

    /** Where the actor stands after each of so many turns. */
    const turns = (count: number): number[] => {
        const xs: number[] = [];
        for (let i = 0; i < count; i++) {
            queue.process();
            xs.push(actor.position.x);
        }
        return xs;
    };

    return { actor, queue, walk, turns };
}

describe('a walking queue', () => {
    it('walks a clear way to its end, one tile a turn', () => {
        const { walk, turns, queue } = createWalker();
        walk([3201, 3200]);

        expect(turns(2)).toEqual([3201, 3201]);
        expect(queue.moving()).toBe(false);
    });

    describe('with a wall across the way', () => {
        it('plans nothing past the wall, not even a leap to the far side', () => {
            const { walk, queue } = createWalker();
            walk([3204, 3200]);

            expect(queue.getLastPosition()).toEqual(new Position(3201, 3200, 0));
        });

        it('walks up to the wall and stops there, rather than not setting off at all', () => {
            const { walk, turns, queue } = createWalker();
            walk([3204, 3200]);

            expect(turns(3)).toEqual([3201, 3201, 3201]);
            expect(queue.moving()).toBe(false);
        });

        it('ignores the waypoints after the wall', () => {
            const { walk, queue } = createWalker();
            walk([3204, 3200], [3204, 3203]);

            expect(queue.getLastPosition()).toEqual(new Position(3201, 3200, 0));
        });
    });
});
