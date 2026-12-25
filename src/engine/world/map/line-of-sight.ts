import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';

/**
 * The collision map's bits for what blocks sight and projectiles: the wall and occupant bits shifted up by
 * nine, which the map sets for walls and objects the cache marks impenetrable. A fence blocks walking but not
 * an arrow; a wall blocks both.
 */
const SIGHT_WALL_NORTH = 0x400;
const SIGHT_WALL_EAST = 0x1000;
const SIGHT_WALL_SOUTH = 0x4000;
const SIGHT_WALL_WEST = 0x10000;
const SIGHT_OCCUPANT = 0x20000;

const SIGHT_BLOCKED_WEST = SIGHT_WALL_WEST | SIGHT_OCCUPANT;
const SIGHT_BLOCKED_EAST = SIGHT_WALL_EAST | SIGHT_OCCUPANT;
const SIGHT_BLOCKED_SOUTH = SIGHT_WALL_SOUTH | SIGHT_OCCUPANT;
const SIGHT_BLOCKED_NORTH = SIGHT_WALL_NORTH | SIGHT_OCCUPANT;

const TILE_SHIFT = 16;
const HALF_TILE = 1 << (TILE_SHIFT - 1);

/** Floor no one walks onto (rock, water). The collision map has it only where something marked it; the map's own is the tile's. */
const BLOCKED_FLOOR = 0x200000;

/**
 * The collision bits of a tile in an instance, the instance's own where it has any, else the world's; and its floor, if asked for.
 */
const flaggedAt = (instance: WorldInstance, x: number, y: number, level: number, mask: number): boolean => {
    if ((mask & BLOCKED_FLOOR) !== 0 && activeWorld.chunkManager.getTile(new Position(x, y, level))?.blocked) {
        return true;
    }
    const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x, y, level));
    const localX = x - chunk.collisionMap.insetX;
    const localY = y - chunk.collisionMap.insetY;
    const instanced = instance.getInstancedChunk(chunk.position.x, chunk.position.y, chunk.position.level).collisionMap.adjacency[localX]?.[
        localY
    ];
    const global = chunk.collisionMap.adjacency[localX]?.[localY];
    const flags = instanced ?? global ?? 0;
    return (flags & mask) !== 0;
};

// The collision bits that keep anyone from standing on a tile: an object on it, or a floor marked blocked
const STAND_BLOCKED = 0x100 | BLOCKED_FLOOR;

/**
 * Whether a tile can be stood on: no object on it and its floor not blocked, in the instance (or the world).
 */
export const standable = (at: Position, instance: WorldInstance = activeWorld.globalInstance): boolean =>
    !flaggedAt(instance, at.x, at.y, at.level, STAND_BLOCKED);

/**
 * The edge of a footprint nearest the other: the anchor when the other lies that way, else the far edge.
 */
const nearestEdge = (from: number, towards: number, size: number): number => (from >= towards ? from : from + size - 1);

/** The collision bits that stop a ray as it enters a tile from each side, and those of them the last tile is let off. */
interface RayFlags {
    west: number;
    east: number;
    south: number;
    north: number;
    exceptLast: number;
}

const SIGHT: RayFlags = {
    west: SIGHT_BLOCKED_WEST,
    east: SIGHT_BLOCKED_EAST,
    south: SIGHT_BLOCKED_SOUTH,
    north: SIGHT_BLOCKED_NORTH,
    exceptLast: SIGHT_OCCUPANT,
};

/** A step's own: the wall on the side it comes from, and whatever keeps anyone from standing there. */
const WALK_OCCUPANT = 0x1280100;
const WALK: RayFlags = {
    west: 0x80 | WALK_OCCUPANT,
    east: 0x8 | WALK_OCCUPANT,
    south: 0x20 | WALK_OCCUPANT,
    north: 0x2 | WALK_OCCUPANT,
    exceptLast: 0,
};

/**
 * The game's ray cast: a step at a time along the longer axis from one footprint to another, refusing at the first tile
 * edge that stops it.
 *
 * @see LinePathFinder in the 2004scape engine, which this follows.
 */
const rayReaches = (
    blocked: RayFlags,
    from: Position,
    to: Position,
    fromSize: number,
    toSize: number,
    instance: WorldInstance,
): boolean => {
    if (from.level !== to.level) {
        return false;
    }
    const level = from.level;
    const startX = nearestEdge(from.x, to.x, fromSize);
    const startY = nearestEdge(from.y, to.y, fromSize);
    const endX = nearestEdge(to.x, from.x, toSize);
    const endY = nearestEdge(to.y, from.y, toSize);
    if (startX === endX && startY === endY) {
        return true;
    }

    const deltaX = endX - startX;
    const deltaY = endY - startY;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    const east = deltaX >= 0;
    const north = deltaY >= 0;
    // Entering a tile from the west means its west edge must be clear, and so on
    let xFlags = east ? blocked.west : blocked.east;
    let yFlags = north ? blocked.south : blocked.north;

    if (absX > absY) {
        const stepX = east ? 1 : -1;
        const offsetY = north ? 0 : -1;
        let scaledY = (startY << TILE_SHIFT) + HALF_TILE + offsetY;
        const tangent = ((deltaY << TILE_SHIFT) / absX) | 0;
        let x = startX;
        while (x !== endX) {
            x += stepX;
            const y = scaledY >> TILE_SHIFT;
            if (x === endX && y === endY) {
                xFlags &= ~blocked.exceptLast;
            }
            if (flaggedAt(instance, x, y, level, xFlags)) {
                return false;
            }
            scaledY += tangent;
            const nextY = scaledY >> TILE_SHIFT;
            if (nextY !== y) {
                if (x === endX && nextY === endY) {
                    yFlags &= ~blocked.exceptLast;
                }
                if (flaggedAt(instance, x, nextY, level, yFlags)) {
                    return false;
                }
            }
        }
        return true;
    }

    const stepY = north ? 1 : -1;
    const offsetX = east ? 0 : -1;
    let scaledX = (startX << TILE_SHIFT) + HALF_TILE + offsetX;
    const tangent = ((deltaX << TILE_SHIFT) / absY) | 0;
    let y = startY;
    while (y !== endY) {
        y += stepY;
        const x = scaledX >> TILE_SHIFT;
        if (x === endX && y === endY) {
            yFlags &= ~blocked.exceptLast;
        }
        if (flaggedAt(instance, x, y, level, yFlags)) {
            return false;
        }
        scaledX += tangent;
        const nextX = scaledX >> TILE_SHIFT;
        if (nextX !== x) {
            if (nextX === endX && y === endY) {
                xFlags &= ~blocked.exceptLast;
            }
            if (flaggedAt(instance, nextX, y, level, xFlags)) {
                return false;
            }
        }
    }
    return true;
};

/**
 * Whether an arrow or a spell can travel from one actor's footprint to another's. The last tile is the target's own, so an
 * occupant there is not in the way.
 */
export const hasLineOfSight = (
    from: Position,
    to: Position,
    fromSize = 1,
    toSize = 1,
    instance: WorldInstance = activeWorld.globalInstance,
): boolean => rayReaches(SIGHT, from, to, fromSize, toSize, instance);

/** Whether one could walk straight from one tile to another, the last included (RuneScript's `lineofwalk`). */
export const hasLineOfWalk = (from: Position, to: Position, instance: WorldInstance = activeWorld.globalInstance): boolean =>
    rayReaches(WALK, from, to, 1, 1, instance);
