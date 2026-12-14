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

export const areasOf = (areas: Area | Area[]): Area[] => (Array.isArray(areas) ? areas : [areas]);
