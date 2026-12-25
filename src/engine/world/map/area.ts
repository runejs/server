import type { Position } from '@engine/world/position';

/**
 * A rectangle of tiles: `w` tiles east from `x` and `h` tiles north from `y`, on one floor or, without a `level`,
 * on every floor. The same shape as a dynamic quest saga's `places`.
 */
export interface Area {
    x: number;
    y: number;
    w: number;
    h: number;
    level?: number;
}

export const areaContains = (area: Area, position: Position): boolean =>
    position.x >= area.x &&
    position.x < area.x + area.w &&
    position.y >= area.y &&
    position.y < area.y + area.h &&
    (area.level === undefined || area.level === position.level);

/** The side of a chunk of the map, the least that a private copy is cut by. */
const CHUNK = 8;

/** Rows of chunks a copy has beyond its radius, on the sides that have more. */
export interface MoreChunks {
    north?: number;
    east?: number;
    south?: number;
    west?: number;
}

/** The whole chunks a private copy of the place around a tile covers: so many past the middle one each way, and more on some sides. */
export const chunksAround = (
    around: { x: number; y: number; level?: number },
    radiusChunks: number,
    { north = 0, east = 0, south = 0, west = 0 }: MoreChunks = {},
): Area => ({
    x: ((around.x >> 3) - radiusChunks - west) * CHUNK,
    y: ((around.y >> 3) - radiusChunks - south) * CHUNK,
    w: (radiusChunks * 2 + 1 + west + east) * CHUNK,
    h: (radiusChunks * 2 + 1 + south + north) * CHUNK,
    level: around.level ?? 0,
});

export const areasOf = (areas: Area | Area[]): Area[] => (Array.isArray(areas) ? areas : [areas]);
