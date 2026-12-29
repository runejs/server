import type { Actor } from '@engine/world/actor/actor';
import { Pathfinding } from '@engine/world/actor/pathfinding';
import { turnClock } from '@engine/world/actor/tick-queue';
import { WalkingQueue } from '@engine/world/actor/walking-queue';
import { Position } from '@engine/world/position';

/** Who is on the chunk west of x 3200, and on the one from there. */
const mockOnChunk: Record<'west' | 'east', Set<unknown>> = { west: new Set(), east: new Set() };
jest.mock('@engine/world', () => ({
    activeWorld: {
        chunkManager: {
            getChunkForWorldPosition: ({ x }: { x: number }) => {
                const side = x < 3200 ? 'west' : 'east';
                return {
                    side,
                    equals: (other: { side: string }) => other.side === side,
                    addNpc: (npc: unknown) => mockOnChunk[side].add(npc),
                    removeNpc: (npc: unknown) => mockOnChunk[side].delete(npc),
                };
            },
        },
    },
}));

/**
 * An NPC on open ground with a wall across x 3202: nothing steps onto that column.
 */
function createWalker() {
    const WALL_X = 3202;
    const actor = {
        type: 'npc',
        inWorld: true,
        position: new Position(3200, 3200, 0),
        metadata: {},
        delayManager: { isDelayed: () => false, holdsFeet: () => false },
        isFrozen: () => false,
        pathfinding: {
            canMoveTo: (_from: Position, to: Position) => to.x !== WALL_X,
            groundLets: (_from: Position, to: Position) => to.x !== WALL_X,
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

    describe('whose next step is left to be picked in its turn', () => {
        it('picks it from what is so by then, and once', () => {
            const { actor, queue, turns } = createWalker();
            let open = new Position(3201, 3200, 0);
            const picks = jest.fn(() => open);
            queue.chooseInTurn(picks);
            open = new Position(3199, 3200, 0);
            expect(picks).not.toHaveBeenCalled();
            expect(turns(2)).toEqual([3199, 3199]);
            expect(actor.walkDirection).toBe(-1);
            expect(picks).toHaveBeenCalledTimes(1);
        });

        it('stands where nothing is picked, or another walk has taken its place', () => {
            const { queue, walk, turns } = createWalker();
            queue.chooseInTurn(() => null);
            expect(turns(1)).toEqual([3200]);
            queue.chooseInTurn(() => new Position(3199, 3200, 0));
            walk([3201, 3200]);
            expect(turns(2)).toEqual([3201, 3201]);
        });

        it('waits with it for as long as it is held', () => {
            const { actor, queue, turns } = createWalker();
            queue.chooseInTurn(() => new Position(3201, 3200, 0));
            actor.isFrozen = () => true;
            expect(turns(2)).toEqual([3200, 3200]);
            actor.isFrozen = () => false;
            expect(turns(1)).toEqual([3201]);
        });
    });

    describe('of a player who held Ctrl', () => {
        const playerWalker = (runEnabled: boolean) => {
            const walker = createWalker();
            Object.assign(walker.actor, { type: 'player', settings: { runEnabled }, stepped: jest.fn(), lock: { mayStandOn: () => true } });
            // Open ground west of the wall, all on one chunk
            walker.actor.position = new Position(3190, 3200, 0);
            return walker;
        };

        it('runs that walk to its end, and walks the next', () => {
            const { walk, turns, queue } = playerWalker(false);
            walk([3195, 3200]);
            queue.runsThisWalk = true;
            expect(turns(4)).toEqual([3192, 3194, 3195, 3195]);
            expect(queue.runsThisWalk).toBe(false);
            walk([3198, 3200]);
            expect(turns(3)).toEqual([3196, 3197, 3198]);
        });

        it('keeps running where an interaction lays the walk out again', () => {
            const { walk, turns, queue } = playerWalker(false);
            walk([3199, 3200]);
            queue.runsThisWalk = true;
            expect(turns(1)).toEqual([3192]);
            walk([3199, 3200]);
            expect(turns(1)).toEqual([3194]);
        });

        it('changes nothing for one set to run, and gives way to the pace a script sets', () => {
            const running = playerWalker(true);
            running.walk([3195, 3200]);
            running.queue.runsThisWalk = true;
            expect(running.turns(2)).toEqual([3192, 3194]);
            const led = playerWalker(false);
            led.walk([3195, 3200]);
            led.queue.runsThisWalk = true;
            led.queue.speed = 'walk';
            expect(led.turns(2)).toEqual([3191, 3192]);
        });
    });

    describe('over the edge of a chunk', () => {
        const stepOver = (onTheWay: (actor: Actor) => void): Actor => {
            const { actor, queue, walk, turns } = createWalker();
            actor.position = new Position(3199, 3200, 0);
            mockOnChunk.west = new Set([actor]);
            mockOnChunk.east = new Set();
            queue.movementEvent.subscribe(() => onTheWay(actor));
            walk([3200, 3200]);
            turns(1);
            return actor;
        };

        it('takes an NPC from the one to the other', () => {
            const actor = stepOver(() => undefined);
            expect([...mockOnChunk.west, ...mockOnChunk.east]).toEqual([actor]);
            expect(mockOnChunk.east.size).toBe(1);
        });

        it('leaves one that the step killed on neither', () => {
            stepOver(actor => Object.assign(actor, { inWorld: false }));
            expect(mockOnChunk.west.size + mockOnChunk.east.size).toBe(0);
        });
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

    /**
     * A player who runs as they click has their walk worked out from a tile they have left by the time the server has it: from here the
     * first step may be a diagonal round a corner. The game takes it along x, or else along y (Lost City 377, PathingEntity.takeStep).
     */
    describe('with a corner in the way', () => {
        const BLOCKED = '3201,3200';
        const walkRound = (blocked: string[], to: [number, number]): string[] => {
            const { actor, walk, queue } = createWalker();
            const allowed = (from: Position, at: Position) =>
                ![`${at.x},${at.y}`, `${at.x},${from.y}`, `${from.x},${at.y}`].some(tile => blocked.includes(tile));
            Object.assign(actor.pathfinding, { canMoveTo: allowed, groundLets: allowed, canStep: allowed });
            walk(to);
            const tiles: string[] = [];
            for (let turn = 0; turn < 8; turn++) {
                const { x, y } = actor.position;
                queue.process();
                if (actor.position.x !== x || actor.position.y !== y) {
                    tiles.push(`${actor.position.x},${actor.position.y}`);
                }
            }
            return tiles;
        };

        it('steps along y where the diagonal and x are shut, and goes on to the tile', () => {
            expect(walkRound([BLOCKED], [3202, 3201])).toEqual(['3200,3201', '3201,3201', '3202,3201']);
        });

        it('steps along x first where both are open', () => {
            expect(walkRound(['3200,3201'], [3201, 3202])).toEqual(['3201,3200', '3201,3201', '3201,3202']);
        });

        it('stops where neither can be taken', () => {
            expect(walkRound([BLOCKED, '3200,3201'], [3202, 3202])).toEqual([]);
        });
    });

    describe('with somebody in the way', () => {
        /** Open ground on which these tiles are stood on: a slanting step wants both corners free, and only the map alone asks for nobody. */
        const among = (type: 'npc' | 'player') => {
            const walker = createWalker();
            const { actor, queue } = walker;
            const stoodOn = new Set<string>();
            const isFree = (x: number, y: number) => !stoodOn.has(`${x},${y}`);
            const canStep = (from: Position, to: Position, stoppedBy = 1) =>
                stoppedBy === 0 || (isFree(to.x, to.y) && isFree(to.x, from.y) && isFree(from.x, to.y));
            const naiveStep = (from: Position, to: Position) =>
                [
                    [to.x, to.y],
                    [to.x, from.y],
                    [from.x, to.y],
                ]
                    .map(([x, y]) => new Position(x, y, 0))
                    .find(step => (step.x !== from.x || step.y !== from.y) && canStep(from, step)) ?? null;
            Object.assign(actor, { type, position: new Position(3190, 3200, 0), stepped: jest.fn(), lock: { mayStandOn: () => true } });
            Object.assign(actor, { settings: { runEnabled: false } });
            Object.assign(actor.pathfinding, { canMoveTo: () => true, groundLets: () => true, canStep, naiveStep });
            const goes = (turns: number): string[] =>
                Array.from({ length: turns }, () => {
                    queue.process();
                    return `${actor.position.x},${actor.position.y}`;
                });
            return { ...walker, stoodOn, goes };
        };

        it('waits, and goes on to the end once the way is free', () => {
            const { walk, goes, stoodOn, queue } = among('npc');
            walk([3193, 3200]);
            stoodOn.add('3192,3200');
            expect(goes(3)).toEqual(['3191,3200', '3191,3200', '3191,3200']);
            expect([queue.heldUp, queue.moving()]).toEqual([true, true]);
            stoodOn.clear();
            expect(goes(3)).toEqual(['3192,3200', '3193,3200', '3193,3200']);
            expect([queue.heldUp, queue.moving()]).toEqual([false, false]);
        });

        it('goes round on a slant, and by the same corners to the end', () => {
            const { walk, goes, stoodOn } = among('npc');
            walk([3192, 3202], [3195, 3202]);
            stoodOn.add('3191,3201');
            // Past the corner of the one who stands there no slanting step is open either
            const [round, onward] = [goes(4), goes(3)];
            expect(round).toEqual(['3191,3200', '3192,3200', '3192,3201', '3192,3202']);
            expect(onward).toEqual(['3193,3202', '3194,3202', '3195,3202']);
        });

        it('goes round on a slant of a route that was planned for it, tile by tile', () => {
            const { actor, goes, stoodOn, queue } = among('npc');
            stoodOn.add('3191,3201');
            const planned = [1, 2, 3, 4].map(n => ({ x: 3190 + n, y: 3200 + n }));
            expect(new Pathfinding(actor).follow(planned)).toBe(true);
            expect(goes(6)).toEqual(['3191,3200', '3192,3200', '3193,3201', '3194,3202', '3194,3203', '3194,3204']);
            expect([queue.heldUp, queue.moving()]).toEqual([false, false]);
        });

        it('at a run keeps the second step it could not take', () => {
            const { walk, goes, stoodOn, queue } = among('npc');
            queue.speed = 'run';
            walk([3194, 3200]);
            stoodOn.add('3192,3200');
            expect(goes(1)).toEqual(['3191,3200']);
            expect(queue.heldUp).toBe(false);
            expect(goes(1)).toEqual(['3191,3200']);
            expect(queue.heldUp).toBe(true);
            stoodOn.clear();
            expect(goes(2)).toEqual(['3193,3200', '3194,3200']);
        });

        it('stands for as long as it is spoken with, though its way is free', () => {
            const { actor, walk, goes, stoodOn } = among('npc');
            walk([3192, 3200]);
            stoodOn.add('3191,3200');
            goes(1);
            stoodOn.clear();
            Object.assign(actor, { mindsSomebody: true });
            expect(goes(2)).toEqual(['3190,3200', '3190,3200']);
            Object.assign(actor, { mindsSomebody: false });
            expect(goes(2)).toEqual(['3191,3200', '3192,3200']);
        });

        it('waits no more once it is sent another way', () => {
            const { walk, goes, stoodOn } = among('npc');
            walk([3193, 3200]);
            stoodOn.add('3191,3200');
            goes(1);
            walk([3190, 3202]);
            expect(goes(2)).toEqual(['3190,3201', '3190,3202']);
        });

        it('ends the walk of a player', () => {
            const { walk, goes, stoodOn, queue } = among('player');
            walk([3193, 3200]);
            stoodOn.add('3191,3200');
            goes(1);
            stoodOn.clear();
            expect(goes(2)).toEqual(['3190,3200', '3190,3200']);
            expect(queue.moving()).toBe(false);
        });
    });

    describe("a script's own step", () => {
        const EAST = 4;
        beforeEach(() => {
            turnClock.tick = 100;
            turnClock.inProgress = true;
        });
        afterEach(() => {
            turnClock.tick = 0;
            turnClock.inProgress = false;
        });

        it('is taken at once, and still to be sent after the turn has processed the walk of an actor now held', () => {
            const { actor, queue } = createWalker();
            expect(queue.stepOnto(new Position(3201, 3200, 0))).toBe(true);
            expect(actor.position.x).toBe(3201);

            actor.delayManager.isDelayed = () => true;
            queue.process();
            expect(actor.walkDirection).toBe(EAST);

            turnClock.tick++;
            queue.process();
            expect(actor.walkDirection).toBe(-1);
        });

        it('goes over a wall, and past whoever stands there', () => {
            const { actor, queue, walk } = createWalker();
            walk([3201, 3200]);
            queue.process();
            turnClock.tick++;
            actor.pathfinding.canStep = () => false;

            expect(queue.stepOnto(new Position(3202, 3200, 0))).toBe(true);
            expect(actor.position.x).toBe(3202);
        });

        it('runs onto a tile two off, over a wall, for one who is set to walk, and leaves their pace as it was', () => {
            const { actor, queue } = createWalker();
            actor.pathfinding.canStep = () => false;
            expect(queue.runOnto(new Position(3201, 3200, 0))).toBe(false);
            expect(queue.runOnto(new Position(3202, 3200, 0))).toBe(true);
            expect(actor.position.x).toBe(3202);
            expect([actor.walkDirection, actor.runDirection]).toEqual([EAST, EAST]);
            expect(queue.speed).toBeNull();
        });

        it('is refused in a tick that has had its step, and onto a tile further off', () => {
            const { actor, queue, walk } = createWalker();
            expect(queue.stepOnto(new Position(3202, 3200, 0))).toBe(false);
            walk([3201, 3200]);
            queue.process();

            expect(queue.stepOnto(new Position(3202, 3200, 0))).toBe(false);
            expect(actor.position.x).toBe(3201);
            expect(actor.walkDirection).toBe(EAST);
        });
    });
});
