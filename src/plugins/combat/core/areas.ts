import { modMultiway } from '@engine/config/config-handler';
import { COMBAT_ZONE_SIZE, combatZoneKey } from '@engine/world/config/combat-areas';
import type { Area } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';
import * as table from '../../../../data/config/combat-areas.json';

/**
 * The areas that change the rules of a fight: the Wilderness, where players may attack each other and the
 * level runs up a step every eight tiles north, and the multi-way areas, where more than one attacker may
 * fight the same target. Both are read from `combat-areas.json`, which carries the game's map squares and
 * zones in `level_squareX_squareY_localX_localY` form.
 */
interface Coord {
    level: number;
    x: number;
    y: number;
}

/**
 * How many tiles a wilderness level spans northwards, and how many tiles a zone is on a side.
 */
const TILES_PER_LEVEL = 8;
const ZONE_SIZE = COMBAT_ZONE_SIZE;
const SQUARE_SIZE = 64;

export const decodeCoord = (coord: string): Coord => {
    const [level, squareX, squareY, localX, localY] = coord.split('_').map(Number);
    return { level, x: squareX * SQUARE_SIZE + localX, y: squareY * SQUARE_SIZE + localY };
};

const wildernessZones = table.wilderness.map(zone => ({ from: decodeCoord(zone.from), to: decodeCoord(zone.to) }));

const zoneKey = combatZoneKey;

const multiwayZones = new Set<string>();
for (const area of table.multiway) {
    for (const zone of area.zones) {
        const { level, x, y } = decodeCoord(zone);
        multiwayZones.add(zoneKey(level, x, y));
    }
}

/**
 * The wilderness level at a position, zero outside the Wilderness: one at its southern edge, a level more for
 * every eight tiles north.
 */
export const wildernessLevel = (position: Position): number => {
    for (const { from, to } of wildernessZones) {
        if (
            position.level >= from.level &&
            position.level <= to.level &&
            position.x >= from.x &&
            position.x <= to.x &&
            position.y >= from.y &&
            position.y <= to.y
        ) {
            return Math.floor((position.y - from.y) / TILES_PER_LEVEL) + 1;
        }
    }
    return 0;
};

/** The Wilderness as areas for the `area_enter` and `area_leave` hooks, a floor at a time. */
export const WILDERNESS_AREAS: Area[] = wildernessZones.flatMap(({ from, to }) =>
    Array.from({ length: to.level - from.level + 1 }, (_, floor) => ({
        x: from.x,
        y: from.y,
        w: to.x - from.x + 1,
        h: to.y - from.y + 1,
        level: from.level + floor,
    })),
);

export const inWilderness = (position: Position): boolean => wildernessLevel(position) > 0;

/**
 * Whether the position lies in a multi-way area, the game's or a mod's, where the single-way rules do not apply.
 * Zones are eight tiles on a side, as the game's are.
 */
export const inMultiwayArea = (position: Position): boolean => {
    const zone = zoneKey(position.level, position.x, position.y);
    return multiwayZones.has(zone) || modMultiway.has(zone);
};

/**
 * The multi-way areas, the game's and the mods', as rectangles for the `area_enter` and `area_leave` hooks: their
 * thousands of zones joined where they lie together, first northwards and then eastwards. No two overlap, but two may
 * touch, so a step out of one may be a step into the next.
 */
export const multiwayAreas = (): Area[] => {
    const left = new Set([...multiwayZones, ...modMultiway]);
    const areas: Area[] = [];
    for (const zone of [...left]) {
        if (!left.has(zone)) {
            continue;
        }
        const [level, startX, startY] = zone.split('_').map(Number);
        const isLeft = (x: number, y: number): boolean => left.has(`${level}_${x}_${y}`);
        let [x, y, w, h] = [startX, startY, 1, 1];
        while (isLeft(x, y - 1)) {
            y--;
            h++;
        }
        while (isLeft(x, y + h)) {
            h++;
        }
        const columnIsLeft = (column: number): boolean => Array.from({ length: h }, (_, row) => y + row).every(row => isLeft(column, row));
        while (columnIsLeft(x - 1)) {
            x--;
            w++;
        }
        while (columnIsLeft(x + w)) {
            w++;
        }
        for (let column = x; column < x + w; column++) {
            for (let row = y; row < y + h; row++) {
                left.delete(`${level}_${column}_${row}`);
            }
        }
        areas.push({ x: x * ZONE_SIZE, y: y * ZONE_SIZE, w: w * ZONE_SIZE, h: h * ZONE_SIZE, level });
    }
    return areas;
};

export const MULTIWAY_ZONE_SIZE = ZONE_SIZE;
