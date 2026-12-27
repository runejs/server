import type { Actor } from '@engine/world/actor/actor';
import { Interaction, type InteractionRequest, type InteractionTarget, settled } from '@engine/world/actor/interaction';
import { createActorHarness, flushPromises } from '@engine/world/actor/utils/_testing';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

jest.mock('@engine/world/map/object-footprint', () => {
    const actual = jest.requireActual('@engine/world/map/object-footprint');
    return {
        ...actual,
        objectFootprint: (object: { x: number; y: number; level: number }) => ({ ...object, width: 5, height: 2 }),
    };
});

// Every object is open to approach from all sides
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findObject: () => ({ rendering: { face: 0 } }),
}));

const mockSight = jest.fn(() => true);
jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: () => mockSight() }));

/**
 * An actor over a real tick queue and delay manager that can be walked by hand, with the interaction ticked
 * after movement, as `Actor.tick()` does.
 */
function createInteractionHarness() {
    const harness = createActorHarness('player');
    const steps: Position[] = [];
    /**
     * Plans a route straight along the y axis that stops one tile short of the destination, as a route to an
     * occupied tile does.
     */
    const canMoveTo = jest.fn((_from: Position, _to: Position) => true);
    const walkTo = jest.fn((destination: Position) => {
        steps.length = 0;
        const from = actor.position;
        const direction = Math.sign(destination.y - from.y);
        for (let y = from.y + direction; y !== destination.y; y += direction) {
            steps.push(new Position(from.x, y, from.level));
        }
    });
    /**
     * Routes to the nearest tile the reach test accepts, looking along the actor's row and column.
     */
    const walkToReach = jest.fn((isReached: (x: number, y: number) => boolean, _searchRadius?: number, _near?: unknown) => {
        steps.length = 0;
        const from = actor.position;
        for (let distance = 1; distance <= 16; distance++) {
            for (const [dx, dy] of [
                [0, distance],
                [0, -distance],
                [distance, 0],
                [-distance, 0],
            ]) {
                if (isReached(from.x + dx, from.y + dy)) {
                    steps.push(new Position(from.x + dx, from.y + dy, from.level));
                    return true;
                }
            }
        }
        return false;
    });
    /** One search asked for one thing after another: by the two above, whose steps are the route it gives. */
    const search = jest.fn((searchRadius: number) => {
        const route = (isFound: boolean): Position[] | null => (isFound && steps.length ? steps.splice(0) : null);
        return {
            toFirstOf: (tiles: readonly Position[]) => {
                for (const tile of tiles) {
                    walkTo(tile);
                    if (steps.length) {
                        return route(true);
                    }
                }
                return null;
            },
            // Step by step to the tile the reach finds, as a route is
            to: (isReached: (x: number, y: number) => boolean) => {
                const [end] = route(walkToReach(isReached, searchRadius)) ?? [];
                const { x: fromX, y: fromY, level } = actor.position;
                return end
                    ? Array.from(
                          { length: Math.abs(end.x - fromX) + Math.abs(end.y - fromY) },
                          (_, n) =>
                              new Position(fromX + Math.sign(end.x - fromX) * (n + 1), fromY + Math.sign(end.y - fromY) * (n + 1), level),
                      )
                    : null;
            },
            near: (area: unknown) => route(walkToReach(() => false, searchRadius, area)),
        };
    });
    const follow = jest.fn((route: Position[] | null) => {
        steps.splice(0, steps.length, ...(route ?? []));
        return steps.length > 0;
    });
    const tileFlags = jest.fn((_x: number, _y: number, _level: number) => 0);
    const face = jest.fn();
    const clearFaceActor = jest.fn();
    const sendMessage = jest.fn();
    const isFrozen = jest.fn(() => false);

    const actor = Object.assign(harness.actor, {
        position: new Position(3200, 3200, 0),
        // Nobody stands in the way here: a step may be taken wherever the map lets it
        pathfinding: { walkTo, walkToReach, search, follow, tileFlags, canMoveTo, canStep: canMoveTo },
        face,
        clearFaceActor,
        sendMessage,
        isFrozen,
        active: true,
    }) as unknown as Actor & { position: Position };
    Object.assign(actor.walkingQueue, {
        moving: () => steps.length > 0,
        clear: () => {
            steps.length = 0;
        },
        add: (x: number, y: number) => {
            steps.push(new Position(x, y, actor.position.level));
        },
        // A step along the planned route, when the interaction takes the turn's movement
        process: () => {
            const step = steps.shift();
            if (step) {
                actor.position = step;
                harness.movementEvent.next();
            }
        },
        resetDirections: () => {
            Object.assign(actor, { walkDirection: -1, runDirection: -1 });
        },
        valid: false,
    });

    const interaction = new Interaction(actor);
    Object.assign(actor, { interaction });

    /**
     * One tick of the actor: delays, queue, then the interaction, which plans, steps and acts.
     */
    const advance = async (ticks = 1): Promise<void> => {
        for (let i = 0; i < ticks; i++) {
            harness.tick();
            interaction.tick();
            await flushPromises();
        }
    };

    const start = (overrides: Partial<InteractionRequest> = {}) => {
        const run = jest.fn();
        interaction.start({ target: { kind: 'position', position: new Position(3200, 3204, 0) }, run, ...overrides });
        return run;
    };

    return {
        ...harness,
        actor,
        interaction,
        advance,
        start,
        walkTo,
        walkToReach,
        search,
        tileFlags,
        canMoveTo,
        face,
        clearFaceActor,
        sendMessage,
        isFrozen,
        steps,
    };
}

describe('an interaction', () => {
    let harness: ReturnType<typeof createInteractionHarness>;

    beforeEach(() => {
        harness = createInteractionHarness();
        mockSight.mockReset().mockReturnValue(true);
    });

    afterEach(() => {
        harness.interaction.destroy();
    });

    describe('with the target already in reach', () => {
        it('should not walk', () => {
            harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });

            expect(harness.walkTo).not.toHaveBeenCalled();
        });

        it('should act on the next tick, with no arrive delay', async () => {
            const run = harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });

            await harness.advance(1);

            expect(run).toHaveBeenCalled();
            expect(harness.delayManager.isDelayed()).toBe(false);
        });

        it('should face the target', async () => {
            harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });

            await harness.advance(1);

            expect(harness.face).toHaveBeenCalledWith(new Position(3201, 3200, 0));
        });

        it('should take no step, dropping any walk under way and the last step direction the sync would repeat', async () => {
            harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });
            harness.steps.push(new Position(3200, 3201, 0));
            Object.assign(harness.actor, { walkDirection: 4, runDirection: -1 });

            await harness.advance(1);

            expect(harness.actor.position).toEqual(new Position(3200, 3200, 0));
            expect(harness.steps).toHaveLength(0);
            expect(harness.actor.walkDirection).toBe(-1);
        });
    });

    describe('with the target four tiles away', () => {
        it('should walk towards it', () => {
            harness.start();

            expect(harness.walkTo).toHaveBeenCalledWith(new Position(3200, 3204, 0), expect.anything());
        });

        it('should not act before arriving', async () => {
            const run = harness.start();

            await harness.advance(2);

            expect(run).not.toHaveBeenCalled();
        });

        describe('on the tick it arrives', () => {
            it('should apply the arrive delay rather than acting at once', async () => {
                const run = harness.start();
                harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));

                await harness.advance(1);

                expect(run).not.toHaveBeenCalled();
                expect(harness.delayManager.isDelayed()).toBe(true);
            });

            it('should act the tick after, once the delay ends', async () => {
                const run = harness.start();
                harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));

                await harness.advance(2);

                expect(run).toHaveBeenCalled();
                expect(harness.delayManager.isDelayed()).toBe(false);
            });

            it('should act at once when the arrive delay is declined', async () => {
                const run = harness.start({ arriveDelay: false });
                harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));

                await harness.advance(1);

                expect(run).toHaveBeenCalled();
            });
        });
    });

    describe('when the player walks off on their own', () => {
        it('should be dropped', async () => {
            const run = harness.start();

            harness.interrupted.next('movement');
            harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));
            await harness.advance(3);

            expect(run).not.toHaveBeenCalled();
            expect(harness.interaction.active).toBe(false);
        });
    });

    describe('when another interaction is started', () => {
        it('should replace the first', async () => {
            const first = harness.start();
            const second = harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });

            await harness.advance(1);

            expect(first).not.toHaveBeenCalled();
            expect(second).toHaveBeenCalled();
        });
    });

    describe('with a ground item used from afar', () => {
        const item = { position: new Position(3200, 3215, 0), removed: false } as WorldItem;

        it('should walk within range and no farther, then act', async () => {
            const run = harness.start({ target: { kind: 'item', item }, approachRange: 10, arriveDelay: false });
            expect(run).not.toHaveBeenCalled();

            await harness.advance(2);

            expect(run).toHaveBeenCalledTimes(1);
            expect(harness.actor.position).toEqual(new Position(3200, 3205, 0));
        });

        it('should act at once from within range, in sight', async () => {
            const near = { ...item, position: new Position(3200, 3204, 0) } as WorldItem;
            const run = harness.start({ target: { kind: 'item', item: near }, approachRange: 10, arriveDelay: false });

            await harness.advance(1);

            expect(run).toHaveBeenCalledTimes(1);
            expect(harness.actor.position).toEqual(new Position(3200, 3200, 0));
        });
    });

    describe('with a ground item to take', () => {
        const at = new Position(3200, 3201, 0);
        const item = { position: at, removed: false } as WorldItem;

        it('should step onto its tile first, though it lies beside them', async () => {
            const run = harness.start({ target: { kind: 'item', item }, arriveDelay: false });
            expect(run).not.toHaveBeenCalled();

            await harness.advance(2);

            expect(harness.actor.position).toEqual(at);
            expect(run).toHaveBeenCalledTimes(1);
        });

        it('should take it from beside the table it lies on', async () => {
            harness.tileFlags.mockImplementation((x, y) => (x === at.x && y === at.y ? 0x100 : 0));
            const run = harness.start({ target: { kind: 'item', item }, arriveDelay: false });

            await harness.advance(1);

            expect(harness.actor.position).toEqual(new Position(3200, 3200, 0));
            expect(run).toHaveBeenCalledTimes(1);
        });

        it('should ask for the way as near to it as there is, for the table it may lie on', () => {
            harness.start({ target: { kind: 'item', item: { ...item, position: new Position(3200, 3204, 0) } as WorldItem } });

            expect(harness.walkToReach).toHaveBeenCalledWith(expect.any(Function), 16, { x: 3200, y: 3204, width: 1, length: 1 });
        });

        it('should take what lies beside them where they are frozen', async () => {
            harness.isFrozen.mockReturnValue(true);
            const run = harness.start({ target: { kind: 'item', item }, arriveDelay: false });

            await harness.advance(1);

            expect(run).toHaveBeenCalledTimes(1);
            expect(harness.sendMessage).not.toHaveBeenCalled();
        });
    });

    describe('with a ground item that is picked up first', () => {
        it('should be dropped without acting', async () => {
            const item = { position: new Position(3200, 3204, 0), removed: false } as WorldItem;
            const run = harness.start({ target: { kind: 'item', item } });

            item.removed = true;
            harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));
            await harness.advance(2);

            expect(run).not.toHaveBeenCalled();
            expect(harness.interaction.active).toBe(false);
        });

        it('should be left where another took it in the tick they both arrived in', async () => {
            const item = { position: new Position(3200, 3201, 0), removed: false } as WorldItem;
            const lost = jest.fn();
            const run = harness.start({ target: { kind: 'item', item }, lost });
            await harness.advance(1);
            // On its tile, and waiting the arrive delay
            expect(harness.actor.position).toEqual(item.position);
            expect(run).not.toHaveBeenCalled();
            item.removed = true;

            await harness.advance(3);

            expect(run).not.toHaveBeenCalled();
            expect(lost).toHaveBeenCalledTimes(1);
        });
    });

    describe('with no way to a target that does not move', () => {
        beforeEach(() => {
            harness.walkTo.mockImplementation(() => undefined);
        });

        it('should give up at once and say so', () => {
            const run = harness.start();

            expect(run).not.toHaveBeenCalled();
            expect(harness.interaction.active).toBe(false);
            expect(harness.sendMessage).toHaveBeenCalledWith("I can't reach that!");
        });
    });

    describe('with no way to another actor', () => {
        const other = { position: new Position(3200, 3204, 0) } as Actor;

        beforeEach(() => {
            harness.walkTo.mockImplementation(() => undefined);
            harness.walkToReach.mockImplementation(() => false);
        });

        it('should give up on the first turn with no route and no step, and say so, as 2004Scape does', async () => {
            const run = harness.start({ target: { kind: 'actor', actor: other } });

            await harness.advance(1);

            expect(run).not.toHaveBeenCalled();
            expect(harness.interaction.active).toBe(false);
            expect(harness.sendMessage).toHaveBeenCalledWith("I can't reach that!");
        });

        it('should have looked as far round as the game does, for all the tiles beside them at once', () => {
            const beside = [new Position(3199, 3204, 0), new Position(3201, 3204, 0)];
            harness.start({ target: { kind: 'actor', actor: other }, approach: () => beside });

            expect(harness.search).toHaveBeenCalledTimes(1);
            expect(harness.search).toHaveBeenCalledWith(64);
        });

        it('should look for the nearest tile it can get to before giving up', async () => {
            harness.start({ target: { kind: 'actor', actor: other } });

            await harness.advance(1);

            expect(harness.walkToReach).toHaveBeenCalledWith(expect.any(Function), expect.any(Number), {
                x: 3200,
                y: 3204,
                width: 1,
                length: 1,
            });
        });
    });

    describe('with someone who can be used across a counter', () => {
        const across = (distance: number): Actor => ({ position: new Position(3200, 3200 + distance, 0), size: 1 }) as Actor;

        it('should use them from two tiles off, given a line of sight', async () => {
            const run = harness.start({ target: { kind: 'actor', actor: across(2) }, approachRange: 2 });

            await harness.advance(1);

            expect(run).toHaveBeenCalled();
            expect(mockSight).toHaveBeenCalled();
        });

        it('should not from there with a wall between', async () => {
            mockSight.mockReturnValue(false);
            const run = harness.start({ target: { kind: 'actor', actor: across(2) }, approachRange: 2 });

            await harness.advance(1);

            expect(run).not.toHaveBeenCalled();
        });

        it('should not from further off, nor from two tiles off without saying so', async () => {
            harness.start({ target: { kind: 'actor', actor: across(3) }, approachRange: 2 });
            expect(harness.walkToReach).toHaveBeenCalledTimes(1);
            harness.start({ target: { kind: 'actor', actor: across(2) } });
            expect(harness.walkToReach).toHaveBeenCalledTimes(2);
        });
    });

    describe('while the actor is delayed', () => {
        // A delay applied between ticks counts down at the start of the next tick, so a two tick delay holds
        // one pass of the interaction, as it holds one pass of the queue
        it('should wait for the delay to end before acting', async () => {
            const run = harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });
            harness.delayManager.applyDelay(2);

            await harness.advance(1);
            expect(run).not.toHaveBeenCalled();

            await harness.advance(1);
            expect(run).toHaveBeenCalled();
        });
    });

    describe('with an NPC that has despawned', () => {
        it('should be dropped without acting', async () => {
            const npc = { type: 'npc', position: new Position(3200, 3204, 0), exists: false } as unknown as Actor;
            const run = harness.start({ target: { kind: 'actor', actor: npc } });

            await harness.advance(2);

            expect(run).not.toHaveBeenCalled();
            expect(harness.interaction.active).toBe(false);
        });
    });

    describe('with an NPC that becomes another', () => {
        it('should be let go of, and the actor stand still', async () => {
            const npc = { type: 'npc', id: 1276, position: new Position(3200, 3210, 0), exists: true } as unknown as Actor;
            const lost = jest.fn();
            const run = harness.start({ target: { kind: 'actor', actor: npc }, lost });
            await harness.advance(1);
            expect(harness.interaction.active).toBe(true);
            const stoodAt = harness.actor.position;

            Object.assign(npc, { id: 1277 });
            await harness.advance(1);

            expect(harness.interaction.active).toBe(false);
            expect(lost).toHaveBeenCalledTimes(1);
            expect(run).not.toHaveBeenCalled();

            await harness.advance(3);
            expect(harness.actor.position).toEqual(stoodAt);
        });
    });

    describe('of a player held where they stand', () => {
        const HELD = "You're frozen and can't move!";

        beforeEach(() => {
            harness.isFrozen.mockReturnValue(true);
            Object.assign(harness.actor, { frozenLine: HELD });
        });

        const CANNOT = "I can't reach that!";

        it('should keep a fight, saying why once a tick, and go on with it once free', async () => {
            const other = { size: 1, position: new Position(3200, 3203, 0) } as Actor;
            const lost = jest.fn();
            const run = harness.start({ target: { kind: 'actor', actor: other }, repeat: true, lost });

            await harness.advance(3);

            expect(harness.sendMessage.mock.calls).toEqual([[HELD], [HELD], [HELD]]);
            expect(harness.actor.position).toEqual(new Position(3200, 3200, 0));
            expect(harness.interaction.active).toBe(true);
            expect(lost).not.toHaveBeenCalled();

            harness.isFrozen.mockReturnValue(false);
            await harness.advance(5);
            expect(run).toHaveBeenCalled();
            expect(harness.sendMessage).toHaveBeenCalledTimes(3);
        });

        it.each([
            ['an item', () => ({ kind: 'item' as const, item: { position: new Position(3200, 3206, 0), removed: false } as WorldItem })],
            ['someone to talk to', () => ({ kind: 'actor' as const, actor: { size: 1, position: new Position(3200, 3206, 0) } as Actor })],
        ])('should give up %s out of reach, saying why once, and not set off once free', async (_, target) => {
            const lost = jest.fn();
            const run = harness.start({ target: target(), lost });

            await harness.advance(1);

            expect(harness.sendMessage.mock.calls).toEqual([[HELD], [CANNOT]]);
            expect(harness.interaction.active).toBe(false);
            expect(lost).toHaveBeenCalledTimes(1);

            harness.isFrozen.mockReturnValue(false);
            await harness.advance(5);
            expect(harness.actor.position).toEqual(new Position(3200, 3200, 0));
            expect(run).not.toHaveBeenCalled();
        });

        it('should give up what they were walking to as they are held, without saying why', () => {
            harness.start();
            harness.interaction.hold();
            expect(harness.interaction.active).toBe(false);
            expect(harness.sendMessage.mock.calls).toEqual([[CANNOT]]);
        });

        it('should keep a fight they were walking to as they are held', () => {
            const other = { size: 1, position: new Position(3200, 3206, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other }, repeat: true });
            harness.interaction.hold();
            expect(harness.interaction.active).toBe(true);
        });

        it('should go on with someone already within reach', async () => {
            const other = { size: 1, position: new Position(3200, 3201, 0) } as Actor;
            const run = harness.start({ target: { kind: 'actor', actor: other } });

            await harness.advance(1);

            expect(run).toHaveBeenCalled();
            expect(harness.sendMessage).not.toHaveBeenCalled();
        });
    });

    describe('with another actor as the target', () => {
        it('should route to a tile beside them, square on', () => {
            const other = { size: 1, position: new Position(3200, 3204, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other } });

            expect(harness.walkToReach).toHaveBeenCalledTimes(1);
            expect(harness.steps.at(-1)).toEqual(new Position(3200, 3203, 0));
        });

        it('should walk again when the route runs out short of them', async () => {
            const other = { size: 1, position: new Position(3200, 3204, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other } });
            harness.steps.splice(0, harness.steps.length, new Position(3200, 3201, 0));

            await harness.advance(2);

            expect(harness.walkToReach).toHaveBeenCalledTimes(2);
        });

        it('should route again the tick they move, even with a turn still ahead, as the OSRS captures show', async () => {
            const other = { size: 1, position: new Position(3203, 3204, 0) } as Actor;
            // North two, then east: a turn ahead, which 2004Scape would walk on to before planning again
            harness.walkToReach.mockImplementationOnce(() => {
                harness.steps.length = 0;
                harness.steps.push(
                    new Position(3200, 3201, 0),
                    new Position(3200, 3202, 0),
                    new Position(3201, 3203, 0),
                    new Position(3202, 3203, 0),
                );
                return true;
            });
            harness.start({ target: { kind: 'actor', actor: other } });

            await harness.advance(1);
            other.position = new Position(3196, 3204, 0);
            await harness.advance(1);

            expect(harness.search).toHaveBeenCalledTimes(2);
        });

        it('should not route again while they stand still', async () => {
            const other = { size: 1, position: new Position(3200, 3206, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other } });

            await harness.advance(2);

            expect(harness.search).toHaveBeenCalledTimes(1);
        });

        it('should route to an approach tile when given one, rather than to the actor', () => {
            const other = { size: 1, position: new Position(3200, 3204, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other }, approach: () => [new Position(3200, 3203, 0)] });

            expect(harness.walkTo).toHaveBeenCalledWith(new Position(3200, 3203, 0));
        });

        describe('looking at them', () => {
            const other = { size: 1, position: new Position(3200, 3204, 0) } as Actor;

            it('should begin with the click, last while walking up, and end the tick after the action', async () => {
                const run = harness.start({ target: { kind: 'actor', actor: other }, arriveDelay: false });
                harness.steps.splice(
                    0,
                    harness.steps.length,
                    new Position(3200, 3201, 0),
                    new Position(3200, 3202, 0),
                    new Position(3200, 3203, 0),
                );
                expect(harness.face).toHaveBeenCalledWith(other, false, false, false);

                await harness.advance(3);
                expect(run).toHaveBeenCalledTimes(1);
                expect(harness.clearFaceActor).not.toHaveBeenCalled();

                await harness.advance(1);
                expect(harness.clearFaceActor).toHaveBeenCalledTimes(1);
                expect(harness.face).toHaveBeenCalledTimes(1);
            });

            it('should wait for the action through an arrive delay', async () => {
                const run = harness.start({ target: { kind: 'actor', actor: other } });
                harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));
                await harness.advance(1);
                expect(run).not.toHaveBeenCalled();
                expect(harness.clearFaceActor).not.toHaveBeenCalled();

                await harness.advance(3);
                expect(run).toHaveBeenCalledTimes(1);
                expect(harness.clearFaceActor).toHaveBeenCalledTimes(1);
            });

            it('should last its tick though the action interrupts, as a window opening does', async () => {
                const run = jest.fn(() => harness.interrupted.next('movement'));
                harness.interaction.start({
                    target: { kind: 'actor', actor: { ...other, position: new Position(3201, 3200, 0) } as Actor },
                    run,
                });

                await harness.advance(1);
                expect(run).toHaveBeenCalledTimes(1);
                expect(harness.clearFaceActor).not.toHaveBeenCalled();

                await harness.advance(1);
                expect(harness.clearFaceActor).toHaveBeenCalledTimes(1);
            });

            it('should not end the look of an interaction that the action began', async () => {
                const next = { size: 1, position: new Position(3201, 3200, 0) } as Actor;
                const run = jest.fn(() => {
                    harness.start({ target: { kind: 'actor', actor: next }, repeat: true, arriveDelay: false });
                });
                harness.interaction.start({ target: { kind: 'actor', actor: next }, arriveDelay: false, run });

                await harness.advance(3);

                expect(harness.clearFaceActor).not.toHaveBeenCalled();
            });
        });

        it('should look at nobody on the way to an object', () => {
            harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });

            expect(harness.clearFaceActor).toHaveBeenCalledTimes(1);
        });
    });

    describe('with a wide object', () => {
        // Five tiles wide and two deep, as the mocked footprint has every object
        const station = { objectId: 12163, x: 3200, y: 3204, level: 0, type: 10, orientation: 0 } as LandscapeObject;

        it('should route to a tile beside the footprint, not its anchor', () => {
            harness.start({ target: { kind: 'object', object: station, position: new Position(3200, 3204, 0) } });

            expect(harness.walkTo).not.toHaveBeenCalled();
            expect(harness.walkToReach).toHaveBeenCalled();
            expect(harness.steps).toEqual([new Position(3200, 3203, 0)]);
        });

        it('should not count a corner of it as reached', () => {
            Object.assign(harness.actor, { position: new Position(3199, 3203, 0) });
            const run = harness.start({ target: { kind: 'object', object: station, position: new Position(3200, 3204, 0) } });

            expect(run).not.toHaveBeenCalled();
            expect(harness.walkToReach).toHaveBeenCalled();
        });
    });

    describe('with a door', () => {
        // Closing the north edge of its tile
        const door = { objectId: 1533, x: 3200, y: 3204, level: 0, type: 0, orientation: 1 } as LandscapeObject;

        it('should route onto its tile rather than stop a tile short', () => {
            const run = harness.start({ target: { kind: 'object', object: door, position: new Position(3200, 3204, 0) } });

            expect(run).not.toHaveBeenCalled();
            expect(harness.steps).toEqual([new Position(3200, 3204, 0)]);
        });
    });

    describe('with its own idea of reach', () => {
        const orthogonal = (actor: Actor, target: InteractionRequest['target']) => {
            const position = target.kind === 'position' ? target.position : actor.position;
            return Math.abs(actor.position.x - position.x) + Math.abs(actor.position.y - position.y) === 1;
        };

        it('should not count a diagonal neighbour as reached', () => {
            const run = harness.start({ target: { kind: 'position', position: new Position(3201, 3201, 0) }, reach: orthogonal });

            expect(run).not.toHaveBeenCalled();
            expect(harness.walkTo).toHaveBeenCalled();
        });

        it('should count an orthogonal neighbour as reached', async () => {
            const run = harness.start({ target: { kind: 'position', position: new Position(3200, 3201, 0) }, reach: orthogonal });

            await harness.advance(1);

            expect(run).toHaveBeenCalled();
            expect(harness.walkTo).not.toHaveBeenCalled();
        });
    });

    describe('when repeating', () => {
        const inReach = { kind: 'position', position: new Position(3201, 3200, 0) } as const;

        it('should act every tick the actor is within reach', async () => {
            const run = harness.start({ target: inReach, repeat: true, arriveDelay: false });

            await harness.advance(3);

            expect(run).toHaveBeenCalledTimes(3);
            expect(harness.interaction.active).toBe(true);
        });

        it('should face a position once, on arrival', async () => {
            harness.start({ target: inReach, repeat: true, arriveDelay: false });

            await harness.advance(3);

            expect(harness.face).toHaveBeenCalledTimes(1);
        });

        describe('against another actor', () => {
            const other = { position: new Position(3200, 3204, 0) } as Actor;

            it('should face them from the start, held through steps and time', async () => {
                harness.start({ target: { kind: 'actor', actor: other }, repeat: true, arriveDelay: false });

                await harness.advance(3);

                expect(harness.face).toHaveBeenCalledTimes(1);
                expect(harness.face).toHaveBeenCalledWith(other, false, false, false);
                expect(harness.clearFaceActor).not.toHaveBeenCalled();
            });

            it('should stop facing them when it ends', async () => {
                const run = harness.start({ target: { kind: 'actor', actor: other }, repeat: true, arriveDelay: false });
                run.mockReturnValue(false);
                harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));

                await harness.advance(2);

                expect(harness.interaction.active).toBe(false);
                expect(harness.clearFaceActor).toHaveBeenCalledTimes(1);
            });

            it('should stop facing them when the actor does something else', () => {
                harness.start({ target: { kind: 'actor', actor: other }, repeat: true, arriveDelay: false });

                harness.interrupted.next('movement');

                expect(harness.clearFaceActor).toHaveBeenCalledTimes(1);
            });
        });

        it('should end when the handler returns false', async () => {
            const run = harness.start({ target: inReach, repeat: true, arriveDelay: false });
            run.mockReturnValueOnce(undefined).mockReturnValueOnce(false);

            await harness.advance(3);

            expect(run).toHaveBeenCalledTimes(2);
            expect(harness.interaction.active).toBe(false);
        });

        it('should end when the handler resolves to false', async () => {
            const run = harness.start({ target: inReach, repeat: true, arriveDelay: false });
            run.mockResolvedValueOnce(false);

            await harness.advance(2);

            expect(run).toHaveBeenCalledTimes(1);
            expect(harness.interaction.active).toBe(false);
        });

        it('should act once on the tick the arrive delay ends, not twice', async () => {
            const run = harness.start({ repeat: true });
            harness.steps.splice(0, harness.steps.length, new Position(3200, 3203, 0));

            await harness.advance(2);

            expect(run).toHaveBeenCalledTimes(1);
            expect(harness.interaction.active).toBe(true);
        });

        it('should be dropped when the actor is interrupted', async () => {
            const run = harness.start({ target: inReach, repeat: true, arriveDelay: false });

            await harness.advance(1);
            harness.interrupted.next('interaction');
            await harness.advance(2);

            expect(run).toHaveBeenCalledTimes(1);
            expect(harness.interaction.active).toBe(false);
        });
    });

    describe('pursuing another actor directly, as an NPC does', () => {
        it('should step straight at them, a tile a tick, without a route', async () => {
            const other = { position: new Position(3203, 3203, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other }, pursuit: 'direct', repeat: true });

            await harness.advance(1);

            expect(harness.walkTo).not.toHaveBeenCalled();
            expect(harness.actor.position).toEqual(new Position(3201, 3201, 0));
        });

        it('should square up beside them rather than step onto their tile', async () => {
            const other = { position: new Position(3201, 3201, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other }, pursuit: 'direct', repeat: true, reach: () => false });

            await harness.advance(1);

            expect(harness.actor.position).toEqual(new Position(3201, 3200, 0));
        });

        it('should stop at a fence and keep trying, rather than go round or give up', async () => {
            const other = { position: new Position(3204, 3200, 0) } as Actor;
            harness.canMoveTo.mockReturnValue(false);
            const run = harness.start({ target: { kind: 'actor', actor: other }, pursuit: 'direct', repeat: true });

            await harness.advance(12);

            expect(harness.actor.position).toEqual(new Position(3200, 3200, 0));
            expect(harness.walkTo).not.toHaveBeenCalled();
            expect(run).not.toHaveBeenCalled();
            expect(harness.interaction.active).toBe(true);
        });

        it('should step off the target when standing on its tile', async () => {
            const other = { position: new Position(3200, 3200, 0) } as Actor;
            harness.start({ target: { kind: 'actor', actor: other }, pursuit: 'direct', repeat: true, reach: () => false });

            await harness.advance(1);

            const { x, y } = harness.actor.position;
            expect(Math.abs(x - 3200) + Math.abs(y - 3200)).toBe(1);
        });

        it('should act a turn after it stepped off the target, and at once when it walks up', async () => {
            const beside = (actor: { position: Position }, target: InteractionTarget) =>
                target.kind === 'actor' &&
                Math.abs(actor.position.x - target.actor.position.x) + Math.abs(actor.position.y - target.actor.position.y) === 1;
            const asInAFight = { pursuit: 'direct', repeat: true, arriveDelay: false, reach: beside } as const;
            const under = { position: new Position(3200, 3200, 0), size: 1 } as Actor;
            const run = harness.start({ ...asInAFight, target: { kind: 'actor', actor: under } });

            await harness.advance(1);
            expect(run).not.toHaveBeenCalled();
            await harness.advance(1);
            expect(run).toHaveBeenCalledTimes(1);

            const { x, y } = harness.actor.position;
            const twoOff = { position: new Position(x + 2, y, 0), size: 1 } as Actor;
            const walkedUp = harness.start({ ...asInAFight, target: { kind: 'actor', actor: twoOff } });

            await harness.advance(1);
            expect(walkedUp).toHaveBeenCalledTimes(1);
        });
    });

    describe('once destroyed', () => {
        it('should not act', async () => {
            const run = harness.start({ target: { kind: 'position', position: new Position(3201, 3200, 0) } });
            harness.interaction.destroy();

            await harness.advance(1);

            expect(run).not.toHaveBeenCalled();
        });
    });
});

describe("an action's handlers, settled", () => {
    it('leave nothing to watch when none works on over ticks', () => {
        expect(settled([undefined, undefined])).toBeUndefined();
    });

    it('hand the interaction a rejection from a handler still waiting, rather than leave it unhandled', async () => {
        await expect(settled([undefined, Promise.reject('Actor destroyed')])).rejects.toBe('Actor destroyed');
    });

    it('resolve once every handler that works on over ticks has finished', async () => {
        await expect(settled([Promise.resolve(1), undefined, Promise.resolve(2)])).resolves.toBeUndefined();
    });
});
