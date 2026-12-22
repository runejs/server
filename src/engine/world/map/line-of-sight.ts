import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';

/** The bits of the collision map that stop one kind of line: a tile's walls by side, and what fills it. */
interface LineBits {
    wallNorth: number;
    wallEast: number;
    wallSouth: number;
    wallWest: number;
    occupant: number;
}

/** What stops someone walking: a wall, a solid object, a floor that is not walked on. */
const WALK: LineBits = { wallNorth: 0x2, wallEast: 0x8, wallSouth: 0x20, wallWest: 0x80, occupant: 0x100 | 0x200000 };

/**
 * What blocks sight and projectiles: the wall and occupant bits shifted up by nine, which the map sets for walls and
 * objects the cache marks impenetrable. A fence blocks walking but not an arrow; a wall blocks both.
 */
const SIGHT: LineBits = { wallNorth: 0x400, wallEast: 0x1000, wallSouth: 0x4000, wallWest: 0x10000, occupant: 0x20000 };

const TILE_SHIFT = 16;
const HALF_TILE = 1 << (TILE_SHIFT - 1);

/**
 * The collision bits of a tile in an instance: the instance's own where it has any, else the world's.
 */
const flaggedAt = (instance: WorldInstance, x: number, y: number, level: number, mask: number): boolean => {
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
const STAND_BLOCKED = 0x100 | 0x200000;

/**
 * Whether a tile can be stood on: no object on it and its floor not blocked, in the instance (or the world).
 */
export const standable = (at: Position, instance: WorldInstance = activeWorld.globalInstance): boolean =>
    !flaggedAt(instance, at.x, at.y, at.level, STAND_BLOCKED);

/**
 * The edge of a footprint nearest the other: the anchor when the other lies that way, else the far edge.
 */
const nearestEdge = (from: number, towards: number, size: number): number => (from >= towards ? from : from + size - 1);

/**
 * Whether an arrow or a spell can travel from one actor's footprint to another's: the game's ray cast, a
 * step at a time along the longer axis, refusing at the first tile edge marked as blocking sight. The last
 * tile is the target's own, so an occupant there is not in the way.
 *
 * @see LinePathFinder in the 2004scape engine, which this follows.
 */
export const hasLineOfSight = (
    from: Position,
    to: Position,
    fromSize = 1,
    toSize = 1,
    instance: WorldInstance = activeWorld.globalInstance,
): boolean =>
    from.level === to.level &&
    lineClear(
        instance,
        from.level,
        [nearestEdge(from.x, to.x, fromSize), nearestEdge(from.y, to.y, fromSize)],
        [nearestEdge(to.x, from.x, toSize), nearestEdge(to.y, from.y, toSize)],
        SIGHT,
        true,
    );

/**
 * Whether one could walk in a straight line from one tile to another: the same ray, stopped by whatever stops a step.
 */
export const hasLineOfWalk = (from: Position, to: Position, instance: WorldInstance = activeWorld.globalInstance): boolean =>
    from.level === to.level && lineClear(instance, from.level, [from.x, from.y], [to.x, to.y], WALK, false);

/** The ray both lines follow; `lastTileOpen` lets it end on a tile that is filled. */
const lineClear = (
    instance: WorldInstance,
    level: number,
    [startX, startY]: [number, number],
    [endX, endY]: [number, number],
    bits: LineBits,
    lastTileOpen: boolean,
): boolean => {
    if (startX === endX && startY === endY) {
        return true;
    }
    const lastOccupant = lastTileOpen ? bits.occupant : 0;

    const deltaX = endX - startX;
    const deltaY = endY - startY;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    const east = deltaX >= 0;
    const north = deltaY >= 0;
    // Entering a tile from the west means its west edge must be clear, and so on
    let xFlags = (east ? bits.wallWest : bits.wallEast) | bits.occupant;
    let yFlags = (north ? bits.wallSouth : bits.wallNorth) | bits.occupant;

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
                xFlags &= ~lastOccupant;
            }
            if (flaggedAt(instance, x, y, level, xFlags)) {
                return false;
            }
            scaledY += tangent;
            const nextY = scaledY >> TILE_SHIFT;
            if (nextY !== y) {
                if (x === endX && nextY === endY) {
                    yFlags &= ~lastOccupant;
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
            yFlags &= ~lastOccupant;
        }
        if (flaggedAt(instance, x, y, level, yFlags)) {
            return false;
        }
        scaledX += tangent;
        const nextX = scaledX >> TILE_SHIFT;
        if (nextX !== x) {
            if (nextX === endX && y === endY) {
                xFlags &= ~lastOccupant;
            }
            if (flaggedAt(instance, nextX, y, level, xFlags)) {
                return false;
            }
        }
    }
    return true;
};
