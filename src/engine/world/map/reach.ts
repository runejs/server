import { findObject } from '@engine/config/config-handler';
import type { LandscapeObject } from '@runejs/filestore';
import { objectFootprint } from './object-footprint';

/**
 * Where a player has to stand to use a map object, as the game decides it: the reach strategies of the client's
 * and server's pathfinder. A wall-type object (a door, a gate) is used from its own tile, from across the edge it
 * closes, or from beside it along the wall; anything else from a tile that shares one of its sides, never a corner,
 * and only from the sides its config leaves open to approach (a staircase is climbed from its foot).
 */

/**
 * The collision flags of a tile on the object's level, as the collision map holds them.
 */
export type TileFlags = (x: number, y: number) => number;

// The wall flags the collision map marks on a tile for a wall along one of its edges
const WALL_NORTH = 0x2;
const WALL_EAST = 0x8;
const WALL_SOUTH = 0x20;
const WALL_WEST = 0x80;

// The sides an object's config (opcode 69) closes to approach, before the object is turned
const BLOCK_NORTH = 0x1;
const BLOCK_EAST = 0x2;
const BLOCK_SOUTH = 0x4;
const BLOCK_WEST = 0x8;

interface Side {
    dx: number;
    dy: number;
    /**
     * The wall flag of a tile on this side of the object's tile that stands between the two.
     */
    wallFacing: number;
}

// By rotation, as a wall's orientation names its edge: west, north, east, south
const SIDES: Side[] = [
    { dx: -1, dy: 0, wallFacing: WALL_EAST },
    { dx: 0, dy: 1, wallFacing: WALL_SOUTH },
    { dx: 1, dy: 0, wallFacing: WALL_WEST },
    { dx: 0, dy: -1, wallFacing: WALL_NORTH },
];

type Tile = { x: number; y: number };

const sideOf = (at: Tile, from: Tile): number => SIDES.findIndex(side => from.x === at.x + side.dx && from.y === at.y + side.dy);

/**
 * A wall (types 0 to 3, and 9 for a diagonal one) on `at`: reached on its own tile, from across an edge it closes,
 * and, for a straight, an L-shaped or a diagonal wall, from a tile beside it along the wall when no wall stands
 * between. A corner post (types 1 and 3) only from its own tile.
 */
const reachesWall = (flags: TileFlags, from: Tile, at: Tile, type: number, rotation: number): boolean => {
    if (from.x === at.x && from.y === at.y) {
        return true;
    }

    const side = sideOf(at, from);
    if (side === -1 || type === 1 || type === 3) {
        return false;
    }

    // The edges the wall closes: a straight wall one, an L-shaped corner two
    const closed = type === 0 ? [rotation] : type === 2 ? [rotation, (rotation + 1) % 4] : [];
    if (closed.includes(side)) {
        return true;
    }
    // A straight wall is not used from behind its own tile
    if (type === 0 && side === (rotation + 2) % 4) {
        return false;
    }

    return (flags(from.x, from.y) & SIDES[side].wallFacing) === 0;
};

// The sides a diagonal wall decoration (type 6, or 7 turned half round) is used from, by its rotation
const DIAGONAL_DECORATION_SIDES = [
    [2, 3],
    [0, 3],
    [0, 1],
    [2, 1],
];

/**
 * A wall decoration (types 4 to 8) on `at`: reached on its own tile; one on a diagonal wall also from the two
 * sides it faces, and one standing free (type 8) from any side, when no wall stands between.
 */
const reachesWallDecoration = (flags: TileFlags, from: Tile, at: Tile, type: number, rotation: number): boolean => {
    if (from.x === at.x && from.y === at.y) {
        return true;
    }
    const side = sideOf(at, from);
    if (side === -1) {
        return false;
    }
    const open =
        type === 8
            ? true
            : type === 6 || type === 7
              ? DIAGONAL_DECORATION_SIDES[(rotation + (type === 7 ? 2 : 0)) % 4].includes(side)
              : false;
    return open && (flags(from.x, from.y) & SIDES[side].wallFacing) === 0;
};

/**
 * The sides closed to approach, turned with the object: a quarter turn moves north's flag to east's.
 */
const turnBlockedSides = (blocked: number, rotation: number): number =>
    rotation === 0 ? blocked : ((blocked << rotation) & 0xf) | (blocked >> (4 - rotation));

/**
 * Anything else, by its footprint: reached from a tile sharing a side with it, on a side its config leaves open,
 * with no wall between; or from inside it, for what can be stood on.
 */
const reachesRectangle = (
    flags: TileFlags,
    from: Tile,
    footprint: { x: number; y: number; width: number; height: number },
    blocked: number,
): boolean => {
    const east = footprint.x + footprint.width - 1;
    const north = footprint.y + footprint.height - 1;
    const alongX = from.x >= footprint.x && from.x <= east;
    const alongY = from.y >= footprint.y && from.y <= north;

    if (alongX && alongY) {
        return true;
    }
    const fromFlags = flags(from.x, from.y);
    if (from.x === footprint.x - 1 && alongY) {
        return (fromFlags & WALL_EAST) === 0 && (blocked & BLOCK_WEST) === 0;
    }
    if (from.x === east + 1 && alongY) {
        return (fromFlags & WALL_WEST) === 0 && (blocked & BLOCK_EAST) === 0;
    }
    if (from.y === footprint.y - 1 && alongX) {
        return (fromFlags & WALL_NORTH) === 0 && (blocked & BLOCK_SOUTH) === 0;
    }
    if (from.y === north + 1 && alongX) {
        return (fromFlags & WALL_SOUTH) === 0 && (blocked & BLOCK_NORTH) === 0;
    }
    return false;
};

/**
 * Whether a player on `from` can use the object, as the game decides it.
 */
export const reachesObject = (flags: TileFlags, from: Tile, object: LandscapeObject): boolean => {
    const { type, orientation } = object;
    if (type <= 3 || type === 9) {
        return reachesWall(flags, from, object, type, orientation);
    }
    if (type <= 8) {
        return reachesWallDecoration(flags, from, object, type, orientation);
    }

    const blocked = findObject(object.objectId)?.rendering?.face ?? 0;
    return reachesRectangle(flags, from, objectFootprint(object), turnBlockedSides(blocked & 0xf, orientation));
};

/**
 * Whether something `fromSize` tiles square on `from` can use a moving entity (an NPC or a player) `toSize` tiles
 * square on `to`: rsmod's `reached` with shape -2, which 2004Scape's engine uses for every op on an NPC or a player
 * (`reachedEntity`). Never from inside the target's footprint; only from a tile sharing a side with it, never a
 * corner; and with no wall on the target's edge between the two along the side they share.
 */
export const reachesEntity = (flags: TileFlags, from: Tile, fromSize: number, to: Tile, toSize: number): boolean => {
    const fromEast = from.x + fromSize - 1;
    const fromNorth = from.y + fromSize - 1;
    const toEast = to.x + toSize - 1;
    const toNorth = to.y + toSize - 1;
    const alongY = (): [number, number] => [Math.max(from.y, to.y), Math.min(fromNorth, toNorth)];
    const alongX = (): [number, number] => [Math.max(from.x, to.x), Math.min(fromEast, toEast)];
    const anyOpen = ([first, last]: [number, number], open: (at: number) => boolean): boolean => {
        for (let at = first; at <= last; at++) {
            if (open(at)) {
                return true;
            }
        }
        return false;
    };

    if (from.x === toEast + 1) {
        return anyOpen(alongY(), y => (flags(toEast, y) & WALL_EAST) === 0);
    }
    if (fromEast === to.x - 1) {
        return anyOpen(alongY(), y => (flags(to.x, y) & WALL_WEST) === 0);
    }
    if (from.y === toNorth + 1) {
        return anyOpen(alongX(), x => (flags(x, toNorth) & WALL_NORTH) === 0);
    }
    if (fromNorth === to.y - 1) {
        return anyOpen(alongX(), x => (flags(x, to.y) & WALL_SOUTH) === 0);
    }
    return false;
};

/** What keeps anybody off a tile, whichever side they come from: something solid on it, or no floor. */
const NOT_STOOD_ON = 0x1280100;

/**
 * Whether a player on `from` can take an item lying on `at`: standing on it, as they walk onto its tile wherever there is a way;
 * and from a tile beside it, no wall between, only where they cannot stand on it (a table, a shelf, a counter) or cannot take the
 * step, being `held`. So Lost City 377's engine has it: an item is tried only in a turn without a step (Player.tryInteract).
 */
export const reachesGroundItem = (flags: TileFlags, from: Tile, at: Tile, held: boolean): boolean =>
    (from.x === at.x && from.y === at.y) || ((held || (flags(at.x, at.y) & NOT_STOOD_ON) !== 0) && reachesEntity(flags, from, 1, at, 1));
