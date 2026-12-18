import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { isPlayer } from '@engine/world/actor/util';
import type { WorldInstance } from '@engine/world/instances';
import type { Chunk } from '@engine/world/map/chunk';
import type { Tile } from '@engine/world/map/chunk-manager';
import { logger } from '@runejs/common';
import { Position } from '../position';

class Point {
    private _parent: Point | null = null;
    private _cost: number = 0;

    public constructor(
        private readonly _x: number,
        private readonly _y: number,
    ) {}

    public equals(point: Point | null): boolean {
        if (point === null) {
            return false;
        }

        if (this._cost === point._cost) {
            if (this._parent === null && point._parent !== null) {
                return false;
            } else if (this._parent !== null && !this._parent.equals(point._parent)) {
                return false;
            }

            return this._x === point._x && this._y === point._y;
        }

        return false;
    }

    public get x(): number {
        return this._x;
    }

    public get y(): number {
        return this._y;
    }

    public get parent(): Point | null {
        return this._parent;
    }

    public set parent(value: Point | null) {
        this._parent = value;
    }

    public get cost(): number {
        return this._cost;
    }

    public set cost(value: number) {
        this._cost = value;
    }
}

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

export class Pathfinding {
    public stopped = false;
    private currentPoint: Point;
    private points: Point[][];
    private closedPoints = new Set<Point>();
    private openPoints = new Set<Point>();

    public constructor(private actor: Actor) {}

    public walkTo(position: Position, options: PathingOptions): void {
        if (!options.pathingSearchRadius) {
            options.pathingSearchRadius = 16;
        }

        try {
            const path = this.pathTo(position.x, position.y, options.pathingSearchRadius);

            if (!path) {
                return;
            }

            const walkingQueue = this.actor.walkingQueue;

            walkingQueue.clear();
            walkingQueue.valid = true;

            if (options.ignoreDestination) {
                path.splice(path.length - 1, 1);
            }

            for (const point of path) {
                walkingQueue.add(point.x, point.y);
            }
        } catch (error) {
            logger.error(error);
        }
    }

    public createTileMap(searchRadius: number = 8): { [key: string]: Tile } {
        const position = this.actor.position;
        const lowestX = position.x - searchRadius;
        const lowestY = position.y - searchRadius;
        const highestX = position.x + searchRadius;
        const highestY = position.y + searchRadius;

        const tiles: Tile[] = [];
        for (let x = lowestX; x < highestX; x++) {
            for (let y = lowestY; y < highestY; y++) {
                tiles.push(activeWorld.chunkManager.getTile(new Position(x, y, this.actor.position.level)));
            }
        }

        return Object.fromEntries(tiles.map(tile => [`${tile.x},${tile.y}`, tile]));
    }

    public pathTo(destinationX: number, destinationY: number, searchRadius: number = 16): Point[] | null {
        const position = this.actor.position;
        const lowestX = position.x - searchRadius;
        const lowestY = position.y - searchRadius;
        const highestX = position.x + searchRadius;
        const highestY = position.y + searchRadius;

        if (destinationX < lowestX || destinationX > highestX || destinationY < lowestY || destinationY > highestY) {
            throw new Error(`Out of range.`);
        }

        const destinationIndexX = destinationX - position.x + searchRadius;
        const destinationIndexY = destinationY - position.y + searchRadius;
        const startingIndexX = searchRadius;
        const startingIndexY = searchRadius;

        const pointLen = searchRadius * 2;

        if (pointLen <= 0) {
            throw new Error(`Why is your search radius zero?`);
        }

        this.points = [...Array(pointLen)].map(e => Array(pointLen));

        for (let x = 0; x < pointLen; x++) {
            for (let y = 0; y < pointLen; y++) {
                this.points[x][y] = new Point(lowestX + x, lowestY + y);
            }
        }

        // Starting point
        this.openPoints = new Set<Point>();
        this.closedPoints = new Set<Point>();
        this.openPoints.add(this.points[startingIndexX][startingIndexY]);

        while (this.openPoints.size > 0) {
            if (this.stopped) {
                return null;
            }

            const bestPoint = this.calculateBestPoint();

            if (!bestPoint || bestPoint.equals(this.points[destinationIndexX][destinationIndexY])) {
                break;
            }

            this.currentPoint = bestPoint;

            this.openPoints.delete(this.currentPoint);
            this.closedPoints.add(this.currentPoint);

            const level = this.actor.position.level;
            const { x, y } = this.currentPoint;
            const indexX = x - lowestX;
            const indexY = y - lowestY;

            // North-West
            if (indexX > 0 && this.points[indexX - 1] && indexY < this.points[indexX - 1].length - 1) {
                if (this.canPathDiagonally(x, y, new Position(x - 1, y + 1, level), -1, 1, 0x1280138, 0x1280108, 0x1280120)) {
                    this.calculateCost(this.points[indexX - 1][indexY + 1]);
                }
            }

            // North-East
            if (indexX < this.points.length - 1 && this.points[indexX + 1] && indexY < this.points[indexX + 1].length - 1) {
                if (this.canPathDiagonally(x, y, new Position(x + 1, y + 1, level), 1, 1, 0x12801e0, 0x1280180, 0x1280120)) {
                    this.calculateCost(this.points[indexX + 1][indexY + 1]);
                }
            }

            // South-West
            if (indexX > 0 && indexY > 0 && this.points[indexX - 1]) {
                if (this.canPathDiagonally(x, y, new Position(x - 1, y - 1, level), -1, -1, 0x128010e, 0x1280108, 0x1280102)) {
                    this.calculateCost(this.points[indexX - 1][indexY - 1]);
                }
            }

            // South-East
            if (indexX < this.points.length - 1 && indexY > 0 && this.points[indexX + 1]) {
                if (this.canPathDiagonally(x, y, new Position(x + 1, y - 1, level), 1, -1, 0x1280183, 0x1280180, 0x1280102)) {
                    this.calculateCost(this.points[indexX + 1][indexY - 1]);
                }
            }

            // West
            if (indexX > 0 && this.canPathNSEW(new Position(x - 1, y, level), 0x1280108)) {
                this.calculateCost(this.points[indexX - 1][indexY]);
            }

            // East
            if (indexX < this.points.length - 1 && this.canPathNSEW(new Position(x + 1, y, level), 0x1280180)) {
                this.calculateCost(this.points[indexX + 1][indexY]);
            }

            // South
            if (indexY > 0 && this.canPathNSEW(new Position(x, y - 1, level), 0x1280102)) {
                this.calculateCost(this.points[indexX][indexY - 1]);
            }

            // North
            if (
                this.points[indexX] &&
                indexY < this.points[indexX].length - 1 &&
                this.canPathNSEW(new Position(x, y + 1, level), 0x1280120)
            ) {
                this.calculateCost(this.points[indexX][indexY + 1]);
            }
        }

        const destinationPoint = this.points[destinationIndexX][destinationIndexY];

        if (!destinationPoint || !destinationPoint.parent) {
            // throw new Error(`Unable to find destination point.`);
            return null;
        }

        // build path
        const path: Point[] = [];
        let point: Point | null = destinationPoint;
        let iterations = 0;

        do {
            if (this.stopped) {
                return null;
            }

            path.push(new Point(point.x, point.y));
            point = point.parent;
            iterations++;

            if (iterations > 1000) {
                throw new Error(`Path iteration overflow, path can not be found.`);
            }

            if (point === null) {
                break;
            }
        } while (!point.equals(this.points[startingIndexX][startingIndexY]));

        return path.reverse();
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
     * The collision flags of a tile as this actor's instance has them: its own where it has changed the tile, the
     * world map's elsewhere.
     */
    public tileFlags(x: number, y: number, level: number): number {
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x, y, level));
        const localX = x - chunk.collisionMap.insetX;
        const localY = y - chunk.collisionMap.insetY;
        const instanced = this.instance.getInstancedChunk(chunk.position.x, chunk.position.y, chunk.position.level).collisionMap.adjacency[
            localX
        ][localY];
        return instanced ?? chunk.collisionMap.adjacency[localX][localY] ?? 0;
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
        const size = searchRadius * 2 + 1;
        const lowestX = originX - searchRadius;
        const lowestY = originY - searchRadius;
        const indexOf = (x: number, y: number): number => (x - lowestX) * size + (y - lowestY);
        const inside = (x: number, y: number): boolean => x >= lowestX && x < lowestX + size && y >= lowestY && y < lowestY + size;

        const cameFrom = new Int32Array(size * size).fill(-1);
        const depth = new Int32Array(size * size);
        const start = indexOf(originX, originY);
        cameFrom[start] = start;
        const queue: number[] = [start];
        const pathTo = (end: number): { x: number; y: number }[] => {
            const path: { x: number; y: number }[] = [];
            for (let index = end; index !== start; index = cameFrom[index]) {
                path.push({ x: lowestX + Math.floor(index / size), y: lowestY + (index % size) });
            }
            return path.reverse();
        };

        // The client's order, with the masks it tests the step against
        const steps: [number, number, (x: number, y: number) => boolean][] = [
            [-1, 0, (x, y) => this.canPathNSEW(new Position(x - 1, y, level), 0x1280108)],
            [1, 0, (x, y) => this.canPathNSEW(new Position(x + 1, y, level), 0x1280180)],
            [0, -1, (x, y) => this.canPathNSEW(new Position(x, y - 1, level), 0x1280102)],
            [0, 1, (x, y) => this.canPathNSEW(new Position(x, y + 1, level), 0x1280120)],
            [-1, -1, (x, y) => this.canPathDiagonally(x, y, new Position(x - 1, y - 1, level), -1, -1, 0x128010e, 0x1280108, 0x1280102)],
            [1, -1, (x, y) => this.canPathDiagonally(x, y, new Position(x + 1, y - 1, level), 1, -1, 0x1280183, 0x1280180, 0x1280102)],
            [-1, 1, (x, y) => this.canPathDiagonally(x, y, new Position(x - 1, y + 1, level), -1, 1, 0x1280138, 0x1280108, 0x1280120)],
            [1, 1, (x, y) => this.canPathDiagonally(x, y, new Position(x + 1, y + 1, level), 1, 1, 0x12801e0, 0x1280180, 0x1280120)],
        ];

        for (let head = 0; head < queue.length; head++) {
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
                    queue.push(next);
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
        const cornerPosition: Position = new Position(cornerX, cornerY, origin.level + 1);
        let cornerChunk: Chunk = activeWorld.chunkManager.getChunkForWorldPosition(cornerPosition);
        const tileAbove: Tile = activeWorld.chunkManager.getTile(cornerPosition);
        if (!tileAbove?.bridge) {
            cornerPosition.level = cornerPosition.level - 1;
            cornerChunk = activeWorld.chunkManager.getChunkForWorldPosition(cornerPosition);
        }
        const localX: number = cornerX - cornerChunk.collisionMap.insetX;
        const localY: number = cornerY - cornerChunk.collisionMap.insetY;

        return { localX, localY, chunk: cornerChunk };
    }

    private calculateCost(point: Point): void {
        if (!this.currentPoint || !point) {
            return;
        }

        const nextStepCost = this.currentPoint.cost + this.calculateCostBetween(this.currentPoint, point);

        if (nextStepCost < point.cost) {
            this.openPoints.delete(point);
            this.closedPoints.delete(point);
        }

        if (!this.openPoints.has(point) && !this.closedPoints.has(point)) {
            point.parent = this.currentPoint;
            point.cost = nextStepCost;
            this.openPoints.add(point);
        }
    }

    private calculateCostBetween(current: Point, destination: Point): number {
        const deltaX = current.x - destination.x;
        const deltaY = current.y - destination.y;
        return (Math.abs(deltaX) + Math.abs(deltaY)) * 10;
    }

    private calculateBestPoint(): Point | null {
        let bestPoint: Point | null = null;

        this.openPoints.forEach(point => {
            if (!bestPoint) {
                bestPoint = point;
            } else if (point.cost < bestPoint.cost) {
                bestPoint = point;
            }
        });

        return bestPoint;
    }

    private canPathNSEW(position: Position, i: number): boolean {
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(position);
        const destinationLocalX: number = position.x - chunk.collisionMap.insetX;
        const destinationLocalY: number = position.y - chunk.collisionMap.insetY;
        return this.movementPermitted(this.instance, chunk, destinationLocalX, destinationLocalY, i);
    }

    private canPathDiagonally(
        originX: number,
        originY: number,
        position: Position,
        offsetX: number,
        offsetY: number,
        destMask: number,
        cornerMask1: number,
        cornerMask2: number,
    ): boolean {
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(position);
        const destinationLocalX: number = position.x - chunk.collisionMap.insetX;
        const destinationLocalY: number = position.y - chunk.collisionMap.insetY;
        return this.diagonalMovementPermitted(
            this.instance,
            position,
            chunk,
            destinationLocalX,
            destinationLocalY,
            originX,
            originY,
            offsetX,
            offsetY,
            destMask,
            cornerMask1,
            cornerMask2,
        );
    }

    /**
     * The instance whose map the actor walks on: its own, NPCs' as well as players', so that an NPC in an instance is
     * stopped by what that instance has put up.
     */
    private get instance(): WorldInstance {
        return this.actor.instance;
    }
}
