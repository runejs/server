import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { WorldInstance } from '@engine/world/instances';
import type { Chunk } from '@engine/world/map/chunk';
import type { Tile } from '@engine/world/map/chunk-manager';
import { SearchFlags } from '@engine/world/map/search-flags';
import { tileFlagsIn } from '@engine/world/map/standing';
import { logger } from '@runejs/common';
import { Position } from '../position';

/** The highest map level; a level above it does not exist. */
const TOP_LEVEL = 3;

export interface PathingOptions {
    pathingSearchRadius?: number;
    ignoreDestination?: boolean;
}

/** The area a walk that cannot reach its target goes as near to as it can: its south-west tile and its size. */
export interface TargetArea {
    x: number;
    y: number;
    width: number;
    length: number;
}

/** How far from the target's area the nearest tile a walk can reach is looked for (rsmod's alternative range). */
const NEAR_RANGE = 10;

/**
 * How far any search for a route goes, each way: the 128-tile square of rsmod's pathfinder, which Lost City's engine
 * routes with (DEFAULT_SEARCH_MAP_SIZE), and more than the client's 104-tile scene. Callers ask for as far as their
 * target is, which may be anywhere: a player who climbs out of a dungeon with a blow still in the air turns on the
 * monster, 6,400 tiles away, when it lands. A search that far goes through 160 million tiles while the world stands still.
 */
const MOST_SEARCHED = 64;
/** More than the world has tiles in a row, for a tile's own number. */
const TILES_ALONG = 1 << 16;

export class Pathfinding {
    public stopped = false;

    public constructor(private actor: Actor) {}

    /**
     * Walks to the tile by the route the client plans (rsmod's breadth-first search, a diagonal one step), so that
     * a route the server plans is the length the client's is; one tile short of it with `ignoreDestination`, as a
     * route to someone standing there stops beside them.
     */
    public walkTo(position: Position, options: PathingOptions): void {
        const path = this.routeToReach((x, y) => x === position.x && y === position.y, options.pathingSearchRadius || 16);
        if (!path) {
            return;
        }
        if (options.ignoreDestination) {
            path.pop();
        }
        const walkingQueue = this.actor.walkingQueue;
        walkingQueue.clear();
        walkingQueue.valid = true;
        for (const step of path) {
            walkingQueue.add(step.x, step.y);
        }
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
        const path = this.routeToReach(isReached, searchRadius, near);
        if (!path) {
            return false;
        }

        const walkingQueue = this.actor.walkingQueue;
        walkingQueue.clear();
        walkingQueue.valid = true;
        for (const step of path) {
            walkingQueue.add(step.x, step.y);
        }
        return walkingQueue.moving();
    }

    /**
     * Walks to the first of the tiles that can be reached, in their own order and not by how near they are; whether a walk was set. One
     * search finds out for all of them: asked for one after another, each that is shut off would cost a search of the whole square.
     */
    public walkToFirstOf(tiles: readonly Position[], searchRadius: number): boolean {
        const orders = new Map<number, number>();
        const keyOf = (x: number, y: number): number => x * TILES_ALONG + y;
        tiles.forEach(({ x, y }, order) => {
            const key = keyOf(x, y);
            if (!orders.has(key)) {
                orders.set(key, order);
            }
        });
        if (orders.size === 0) {
            return false;
        }
        let first = Number.POSITIVE_INFINITY;
        const isBest = (x: number, y: number): boolean => {
            const order = orders.get(keyOf(x, y));
            if (order !== undefined && order < first) {
                first = order;
            }
            return order === 0;
        };
        if (this.walkToReach(isBest, searchRadius)) {
            return true;
        }
        if (first === Number.POSITIVE_INFINITY) {
            return false;
        }
        const { x, y } = tiles[first];
        return this.walkToReach((toX, toY) => toX === x && toY === y, searchRadius);
    }

    /**
     * The collision flags of a tile as this actor's instance has them: its own where it has changed the tile, the
     * world map's elsewhere.
     */
    public tileFlags(x: number, y: number, level: number): number {
        return tileFlagsIn(this.instance, x, y, level);
    }

    /**
     * The tiles from the actor to the first accepted tile, the actor's own excluded, or null when none can be reached
     * within the search square.
     */
    private routeToReach(
        isReached: (x: number, y: number) => boolean,
        searchRadius: number,
        near?: TargetArea,
    ): { x: number; y: number }[] | null {
        const { x: originX, y: originY, level } = this.actor.position;
        searchRadius = Math.min(searchRadius, MOST_SEARCHED);
        const size = searchRadius * 2 + 1;
        const lowestX = originX - searchRadius;
        const lowestY = originY - searchRadius;
        const indexOf = (x: number, y: number): number => (x - lowestX) * size + (y - lowestY);
        const inside = (x: number, y: number): boolean => x >= lowestX && x < lowestX + size && y >= lowestY && y < lowestY + size;

        const cameFrom = new Int32Array(size * size).fill(-1);
        const depth = new Int32Array(size * size);
        const start = indexOf(originX, originY);
        cameFrom[start] = start;
        // Each tile enters the queue once at most
        const queue = new Int32Array(size * size);
        queue[0] = start;
        let tail = 1;
        const pathTo = (end: number): { x: number; y: number }[] => {
            const path: { x: number; y: number }[] = [];
            for (let index = end; index !== start; index = cameFrom[index]) {
                path.push({ x: lowestX + Math.floor(index / size), y: lowestY + (index % size) });
            }
            return path.reverse();
        };

        // The client's order, with the masks it tests the step against: the tile stepped onto, and for a diagonal the
        // two tiles beside it on the way. Each tile's flags are read from the map once for the whole search
        const flags = new SearchFlags(this.instance, lowestX - 1, lowestY - 1, size + 2, level);
        const straight = (dx: number, dy: number, mask: number) => (x: number, y: number) => flags.open(x + dx, y + dy, mask);
        const diagonal = (dx: number, dy: number, mask: number, cornerX: number, cornerY: number) => (x: number, y: number) =>
            flags.open(x + dx, y + dy, mask) && flags.cornerOpen(x + dx, y, cornerX) && flags.cornerOpen(x, y + dy, cornerY);
        const steps: [number, number, (x: number, y: number) => boolean][] = [
            [-1, 0, straight(-1, 0, 0x1280108)],
            [1, 0, straight(1, 0, 0x1280180)],
            [0, -1, straight(0, -1, 0x1280102)],
            [0, 1, straight(0, 1, 0x1280120)],
            [-1, -1, diagonal(-1, -1, 0x128010e, 0x1280108, 0x1280102)],
            [1, -1, diagonal(1, -1, 0x1280183, 0x1280180, 0x1280102)],
            [-1, 1, diagonal(-1, 1, 0x1280138, 0x1280108, 0x1280120)],
            [1, 1, diagonal(1, 1, 0x12801e0, 0x1280180, 0x1280120)],
        ];

        for (let head = 0; head < tail; head++) {
            if (this.stopped) {
                return null;
            }

            const current = queue[head];
            const x = lowestX + Math.floor(current / size);
            const y = lowestY + (current % size);

            if (current !== start && isReached(x, y)) {
                return pathTo(current);
            }

            for (const [dx, dy, open] of steps) {
                const nextX = x + dx;
                const nextY = y + dy;
                if (!inside(nextX, nextY)) {
                    continue;
                }
                const next = indexOf(nextX, nextY);
                if (cameFrom[next] === -1 && open(x, y)) {
                    cameFrom[next] = current;
                    depth[next] = depth[current] + 1;
                    queue[tail++] = next;
                }
            }
        }

        if (!near) {
            return null;
        }
        // As near as it gets: the reached tile within ten of the area closest to it, the shortest way there among equals
        let best = -1;
        let bestCost = Number.POSITIVE_INFINITY;
        for (let x = near.x - NEAR_RANGE; x <= near.x + near.width - 1 + NEAR_RANGE; x++) {
            for (let y = near.y - NEAR_RANGE; y <= near.y + near.length - 1 + NEAR_RANGE; y++) {
                if (!inside(x, y)) {
                    continue;
                }
                const index = indexOf(x, y);
                if (cameFrom[index] === -1) {
                    continue;
                }
                const dx = x < near.x ? near.x - x : x > near.x + near.width - 1 ? x - (near.x + near.width - 1) : 0;
                const dy = y < near.y ? near.y - y : y > near.y + near.length - 1 ? y - (near.y + near.length - 1) : 0;
                const cost = dx * dx + dy * dy;
                if (cost < bestCost || (cost === bestCost && depth[index] < depth[best])) {
                    best = index;
                    bestCost = cost;
                }
            }
        }
        return best === -1 ? null : pathTo(best);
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
     * checked.
     */
    public canStep(from: Position, to: Position): boolean {
        const dx = Math.sign(to.x - from.x);
        const dy = Math.sign(to.y - from.y);
        const size = this.actor.size;
        const stoppedBy = this.actor.stoppedByFlags;
        const occupancy = this.instance.occupancy;
        const stopped = (x: number, y: number): boolean => stoppedBy !== 0 && (occupancy.flags(x, y, from.level) & stoppedBy) !== 0;

        if (size > 1) {
            if (dx !== 0 && dy !== 0) {
                const across = new Position(from.x + dx, from.y, from.level);
                const up = new Position(from.x, from.y + dy, from.level);
                return (
                    this.canStep(from, across) &&
                    this.canStep(across, new Position(across.x, across.y + dy, from.level)) &&
                    this.canStep(from, up) &&
                    this.canStep(up, new Position(up.x + dx, up.y, from.level))
                );
            }
            for (let i = 0; i < size; i++) {
                // The tile on the leading edge in this row (or column), and the one beyond it
                const edgeX = dx > 0 ? from.x + size - 1 : dx < 0 ? from.x : from.x + i;
                const edgeY = dy > 0 ? from.y + size - 1 : dy < 0 ? from.y : from.y + i;
                const edge = new Position(dx !== 0 ? edgeX : from.x + i, dy !== 0 ? edgeY : from.y + i, from.level);
                const beyond = new Position(edge.x + dx, edge.y + dy, from.level);
                if (!this.canMoveTo(edge, beyond) || stopped(beyond.x, beyond.y)) {
                    return false;
                }
            }
            return true;
        }

        if (!this.canMoveTo(from, to) || stopped(to.x, to.y)) {
            return false;
        }
        return dx === 0 || dy === 0 || (!stopped(to.x, from.y) && !stopped(from.x, to.y));
    }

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
            this.movementPermitted(instance, destinationGlobalChunk, destinationLocalX, destinationLocalY, destMask) &&
            this.movementPermitted(instance, corner1.chunk, corner1.localX, corner1.localY, cornerMask1) &&
            this.movementPermitted(instance, corner2.chunk, corner2.localX, corner2.localY, cornerMask2)
        );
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
