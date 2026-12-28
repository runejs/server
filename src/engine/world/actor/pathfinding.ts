import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { WorldInstance } from '@engine/world/instances';
import type { Chunk } from '@engine/world/map/chunk';
import type { Tile } from '@engine/world/map/chunk-manager';
import { letsStep } from '@engine/world/map/move-restrict';
import { tileFlagsIn } from '@engine/world/map/standing';
import { logger } from '@runejs/common';
import { Position } from '../position';
import { type Route, RouteSearch, type TargetArea } from './route-search';

/** The highest map level; a level above it does not exist. */
const TOP_LEVEL = 3;

export interface PathingOptions {
    pathingSearchRadius?: number;
    ignoreDestination?: boolean;
}

/** The tiles of a route on which it turns, and its last: between two of them it is straight, or on one slant. */
const turnsOf = (route: Route, start: { x: number; y: number }): Route =>
    route.filter(({ x, y }, i) => {
        const before = route[i - 1] ?? start;
        const after = route[i + 1];
        return !after || after.x - x !== x - before.x || after.y - y !== y - before.y;
    });

export class Pathfinding {
    public constructor(private actor: Actor) {}

    /**
     * The ways from where the actor stands, that far each way. For one who has several things to ask before they know where they go: each
     * further question costs no further search. It is only good until the next one is made.
     */
    public search(searchRadius: number): RouteSearch {
        return new RouteSearch(this.instance, this.actor.position, searchRadius);
    }

    /**
     * Sets out along a route, in place of any other; whether there is one, and a step to it. The walk is told the turns of the route and its
     * end alone, as the game's waypoints are: whoever has to go round somebody makes for the next of these, not for each tile between.
     */
    public follow(route: Route | null): boolean {
        if (!route) {
            return false;
        }
        const { walkingQueue } = this.actor;
        walkingQueue.clear();
        walkingQueue.valid = true;
        for (const { x, y } of turnsOf(route, this.actor.position)) {
            walkingQueue.add(x, y);
        }
        return walkingQueue.moving();
    }

    /**
     * Walks to the tile by the route the client plans (rsmod's breadth-first search, a diagonal one step), so that
     * a route the server plans is the length the client's is; one tile short of it with `ignoreDestination`, as a
     * route to someone standing there stops beside them.
     */
    public walkTo(position: Position, options: PathingOptions): void {
        const route = this.search(options.pathingSearchRadius || 16).to((x, y) => x === position.x && y === position.y);
        this.follow(route && options.ignoreDestination ? route.slice(0, -1) : route);
    }

    /**
     * Walks to the nearest tile `isReached` accepts, other than the one the actor stands on, by the route the
     * client plans for a click on an object: breadth first, a diagonal counting as one step, trying west, east,
     * south, north, then the diagonals, and stopping at the first tile taken off the queue that is accepted. The
     * server planning the same route is what has a player stop where the client showed them going.
     *
     * When no accepted tile can be reached and `near` names the target's area, the walk goes as near to it as it can
     * instead (rsmod's alternative route, which 2004Scape's engine asks for): to the reachable tile within ten of the
     * area that is closest to it, by squared distance, and the shortest way there among equals. Whether a walk was
     * set; none when the actor already stands as near as it gets.
     */
    public walkToReach(isReached: (x: number, y: number) => boolean, searchRadius: number = 16, near?: TargetArea): boolean {
        const search = this.search(searchRadius);
        return this.follow(search.to(isReached) ?? (near ? search.near(near) : null));
    }

    /**
     * The collision flags of a tile as this actor's instance has them: its own where it has changed the tile, the
     * world map's elsewhere.
     */
    public tileFlags(x: number, y: number, level: number): number {
        return tileFlagsIn(this.instance, x, y, level);
    }

    /**
     * 2004Scape's takeStep for a single-tile walker: the step straight towards the tile, diagonal if it is, then the
     * step along x alone, then along y alone; none when all are blocked or the walker is already there. NPCs and
     * followers walk this way, never round anything.
     */
    public naiveStep(from: Position, to: Position): Position | null {
        const dx = Math.sign(to.x - from.x);
        const dy = Math.sign(to.y - from.y);
        if (dx === 0 && dy === 0) {
            return null;
        }
        const tries: [number, number][] = [[dx, dy]];
        if (dx !== 0 && dy !== 0) {
            tries.push([dx, 0], [0, dy]);
        }
        for (const [stepX, stepY] of tries) {
            const step = new Position(from.x + stepX, from.y + stepY, from.level);
            if (this.canStep(from, step)) {
                return step;
            }
        }
        return null;
    }

    /**
     * Whether the actor may take the step, as the game checks a step when it is taken (rsmod's canTravel): the map
     * lets every tile of its footprint through, and nothing that stops it stands where it is stepping
     * ({@link Occupancy}). A big NPC checks the edge it steps across, a tile per row, and steps diagonally only where
     * it could have gone either way round in two straight steps (live OSRS's blue dragons, King Scorpion and
     * hellhounds step diagonally, against 2004Scape's straight-only rule); a single tile's diagonal is stopped by
     * something on either corner as well. The route a player plans ignores who stands where; only the steps are
     * checked. `stoppedBy` is whom it is stopped by, the actor's own rule unless given: 0 asks the map alone.
     */
    public canStep(from: Position, to: Position, stoppedBy: number = this.actor.stoppedByFlags): boolean {
        const dx = Math.sign(to.x - from.x);
        const dy = Math.sign(to.y - from.y);
        const size = this.actor.size;
        const occupancy = this.instance.occupancy;
        const stopped = (x: number, y: number): boolean => stoppedBy !== 0 && (occupancy.flags(x, y, from.level) & stoppedBy) !== 0;

        if (size > 1) {
            if (dx !== 0 && dy !== 0) {
                const across = new Position(from.x + dx, from.y, from.level);
                const up = new Position(from.x, from.y + dy, from.level);
                return (
                    this.canStep(from, across, stoppedBy) &&
                    this.canStep(across, new Position(across.x, across.y + dy, from.level), stoppedBy) &&
                    this.canStep(from, up, stoppedBy) &&
                    this.canStep(up, new Position(up.x + dx, up.y, from.level), stoppedBy)
                );
            }
            for (let i = 0; i < size; i++) {
                // The tile on the leading edge in this row (or column), and the one beyond it
                const edgeX = dx > 0 ? from.x + size - 1 : dx < 0 ? from.x : from.x + i;
                const edgeY = dy > 0 ? from.y + size - 1 : dy < 0 ? from.y : from.y + i;
                const edge = new Position(dx !== 0 ? edgeX : from.x + i, dy !== 0 ? edgeY : from.y + i, from.level);
                const beyond = new Position(edge.x + dx, edge.y + dy, from.level);
                if (!this.groundLets(edge, beyond) || stopped(beyond.x, beyond.y)) {
                    return false;
                }
            }
            return true;
        }

        if (!this.groundLets(from, to) || stopped(to.x, to.y)) {
            return false;
        }
        return dx === 0 || dy === 0 || (!stopped(to.x, from.y) && !stopped(from.x, to.y));
    }

    /** Whether the ground lets the actor take the step, by where it walks: for a duck the water, for most the land. Who stands there is not asked. */
    public groundLets(from: Position, to: Position): boolean {
        const { moveRestrict } = this.actor;
        return moveRestrict === undefined || moveRestrict === 'normal'
            ? this.canMoveTo(from, to)
            : letsStep(moveRestrict, this.instance, from, to);
    }

    /** Whether one on land could step from one tile onto the next: what stands between two who fight asks it too, wherever either of them walks. */
    public canMoveTo(origin: Position, destination: Position): boolean {
        const destinationChunk: Chunk = activeWorld.chunkManager.getChunkForWorldPosition(destination);
        const tile: Tile = activeWorld.chunkManager.getTile(destination);

        if (tile?.blocked) {
            return false;
        }

        const initialX: number = origin.x;
        const initialY: number = origin.y;
        const destinationLocalX: number = destination.x - destinationChunk.collisionMap.insetX;
        const destinationLocalY: number = destination.y - destinationChunk.collisionMap.insetY;

        // West
        if (destination.x < initialX && destination.y == initialY) {
            if (!this.movementPermitted(this.instance, destinationChunk, destinationLocalX, destinationLocalY, 0x1280108)) {
                return false;
            }
        }

        // East
        if (destination.x > initialX && destination.y == initialY) {
            if (!this.movementPermitted(this.instance, destinationChunk, destinationLocalX, destinationLocalY, 0x1280180)) {
                return false;
            }
        }

        // South
        if (destination.y < initialY && destination.x == initialX) {
            if (!this.movementPermitted(this.instance, destinationChunk, destinationLocalX, destinationLocalY, 0x1280102)) {
                return false;
            }
        }

        // North
        if (destination.y > initialY && destination.x == initialX) {
            if (!this.movementPermitted(this.instance, destinationChunk, destinationLocalX, destinationLocalY, 0x1280120)) {
                return false;
            }
        }

        // South-West
        if (destination.x < initialX && destination.y < initialY) {
            if (
                !this.diagonalMovementPermitted(
                    this.instance,
                    origin,
                    destinationChunk,
                    destinationLocalX,
                    destinationLocalY,
                    initialX,
                    initialY,
                    -1,
                    -1,
                    0x128010e,
                    0x1280108,
                    0x1280102,
                )
            ) {
                return false;
            }
        }

        // South-East
        if (destination.x > initialX && destination.y < initialY) {
            if (
                !this.diagonalMovementPermitted(
                    this.instance,
                    origin,
                    destinationChunk,
                    destinationLocalX,
                    destinationLocalY,
                    initialX,
                    initialY,
                    1,
                    -1,
                    0x1280183,
                    0x1280180,
                    0x1280102,
                )
            ) {
                return false;
            }
        }

        // North-West
        if (destination.x < initialX && destination.y > initialY) {
            if (
                !this.diagonalMovementPermitted(
                    this.instance,
                    origin,
                    destinationChunk,
                    destinationLocalX,
                    destinationLocalY,
                    initialX,
                    initialY,
                    -1,
                    1,
                    0x1280138,
                    0x1280108,
                    0x1280120,
                )
            ) {
                return false;
            }
        }

        // North-East
        if (destination.x > initialX && destination.y > initialY) {
            if (
                !this.diagonalMovementPermitted(
                    this.instance,
                    origin,
                    destinationChunk,
                    destinationLocalX,
                    destinationLocalY,
                    initialX,
                    initialY,
                    1,
                    1,
                    0x12801e0,
                    0x1280180,
                    0x1280120,
                )
            ) {
                return false;
            }
        }

        return true;
    }

    public movementPermitted(
        instance: WorldInstance,
        globalChunk: Chunk,
        destinationLocalX: number,
        destinationLocalY: number,
        i: number,
    ): boolean {
        const instancedAdjacency = instance.getInstancedChunk(globalChunk.position.x, globalChunk.position.y, globalChunk.position.level)
            .collisionMap.adjacency;
        const globalAdjacency = globalChunk.collisionMap.adjacency;

        try {
            const instancedAdjacencyForTile = instancedAdjacency[destinationLocalX][destinationLocalY];

            const instancedTileFlags = instancedAdjacencyForTile === null ? null : instancedAdjacencyForTile & i;

            const globalAdjacencyForTile = globalAdjacency[destinationLocalX][destinationLocalY];

            const globalTileFlags = globalAdjacencyForTile === null ? null : globalAdjacencyForTile & i;

            return instancedTileFlags === null ? globalTileFlags === 0 : instancedTileFlags === 0;
        } catch (error) {
            logger.error(`Unable to calculate movement permission for local coordinates ${destinationLocalX},${destinationLocalY}.`);
            return false;
        }
    }

    public diagonalMovementPermitted(
        instance: WorldInstance,
        origin: Position,
        destinationGlobalChunk: Chunk,
        destinationLocalX: number,
        destinationLocalY: number,
        initialX: number,
        initialY: number,
        offsetX: number,
        offsetY: number,
        destMask: number,
        cornerMask1: number,
        cornerMask2: number,
    ): boolean {
        const corner1 = this.findLocalCornerChunk(initialX + offsetX, initialY, origin);
        const corner2 = this.findLocalCornerChunk(initialX, initialY + offsetY, origin);

        return (
            !this.isBlockedFloor(initialX + offsetX, initialY, origin.level) &&
            !this.isBlockedFloor(initialX, initialY + offsetY, origin.level) &&
            this.movementPermitted(instance, destinationGlobalChunk, destinationLocalX, destinationLocalY, destMask) &&
            this.movementPermitted(instance, corner1.chunk, corner1.localX, corner1.localY, cornerMask1) &&
            this.movementPermitted(instance, corner2.chunk, corner2.localX, corner2.localY, cornerMask2)
        );
    }

    /**
     * Whether the floor itself (water, say) lets nobody onto it. A diagonal step is stopped by it on either corner, as by a wall: the client's
     * map and rsmod's keep it among the flags that their masks test, ours does not.
     */
    private isBlockedFloor(x: number, y: number, level: number): boolean {
        return activeWorld.chunkManager.getTile(new Position(x, y, level))?.blocked === true;
    }

    public findLocalCornerChunk(cornerX: number, cornerY: number, origin: Position): { localX: number; localY: number; chunk: Chunk } {
        // A bridge is mapped a level above where it is walked; the top level (3) has nothing above it
        const cornerPosition: Position = new Position(cornerX, cornerY, Math.min(origin.level + 1, TOP_LEVEL));
        let cornerChunk: Chunk = activeWorld.chunkManager.getChunkForWorldPosition(cornerPosition);
        // Reading a level 4 threw for any actor stepping diagonally on a top floor (Falador castle's White Knights)
        const tileAbove: Tile | null = origin.level < TOP_LEVEL ? activeWorld.chunkManager.getTile(cornerPosition) : null;
        if (!tileAbove?.bridge) {
            cornerPosition.level = origin.level;
            cornerChunk = activeWorld.chunkManager.getChunkForWorldPosition(cornerPosition);
        }
        const localX: number = cornerX - cornerChunk.collisionMap.insetX;
        const localY: number = cornerY - cornerChunk.collisionMap.insetY;

        return { localX, localY, chunk: cornerChunk };
    }

    /**
     * The instance whose map the actor walks on: its own, NPCs' as well as players', so that an NPC in an instance is
     * stopped by what that instance has put up.
     */
    private get instance(): WorldInstance {
        return this.actor.instance;
    }
}
