import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * What lies where in the Rogues' Den's maze, read off the map itself: the tiles that set each trap off, and the ground each pendulum
 * and blade takes up. A trap in a wall is set off from the tile before it; one that has to be got past, from any tile it covers.
 */
export type TrapKind = 'spikes' | 'explosion' | 'spring' | 'wall-spikes' | 'gas' | 'crusher' | 'spinning-blades';
export type ObstacleKind = 'pendulum' | 'blade' | 'wall-blade' | 'saw';

export interface Trap {
    kind: TrapKind;
    object: LandscapeObject;
}

/** An obstacle lies across the player's way: along x or y, from `start`, so many tiles deep. */
export interface Obstacle {
    kind: ObstacleKind;
    object: LandscapeObject;
    axis: 'x' | 'y';
    start: number;
    deep: number;
}

const FLOOR_TRAPS: Record<number, TrapKind> = { 7227: 'spikes', 7230: 'explosion', 7245: 'spring' };
const WALL_TRAPS: Record<number, TrapKind> = { 7229: 'gas', 7249: 'crusher' };
const WALL_SPIKES = 7228;
const SPINNING_BLADES = 7224;
/** By object: what it is, how wide and how deep before it is turned. */
const OBSTACLES: Record<number, [kind: ObstacleKind, width: number, depth: number]> = {
    7241: ['pendulum', 3, 3],
    7225: ['wall-blade', 2, 3],
    7248: ['saw', 2, 2],
    7252: ['blade', 1, 2],
};
export const TRAPS = [...Object.keys(FLOOR_TRAPS), ...Object.keys(WALL_TRAPS)].map(Number).concat(WALL_SPIKES);

/** The way an object faces, by its turn: west, north, east, south. */
export const FACES: [dx: number, dy: number][] = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
];

const MAP_SQUARES = [46, 47].flatMap(x => [78, 79].map(y => [x, y] as const));
const MAZE_LEVEL = 1;

const keyOf = (x: number, y: number): string => `${x},${y}`;
interface MazeMap {
    traps: Map<string, Trap[]>;
    obstacles: Map<string, Obstacle>;
}
let map: MazeMap | null = null;

const tilesOf = (x: number, y: number, width: number, height: number): [number, number][] =>
    Array.from({ length: width * height }, (_, i) => [x + (i % width), y + Math.floor(i / width)]);

const readMap = (): MazeMap => {
    const traps = new Map<string, Trap[]>();
    const obstacles = new Map<string, Obstacle>();
    const setTrap = (kind: TrapKind, object: LandscapeObject, tiles: [number, number][]): void => {
        for (const [x, y] of tiles) {
            traps.set(keyOf(x, y), [...(traps.get(keyOf(x, y)) ?? []), { kind, object }]);
        }
    };
    const setObstacle = (obstacle: Obstacle, tiles: [number, number][]): void => {
        for (const [x, y] of tiles) {
            obstacles.set(keyOf(x, y), obstacle);
        }
    };
    const { chunkManager } = activeWorld;
    for (const [squareX, squareY] of MAP_SQUARES) {
        chunkManager.registerMapRegion(squareX, squareY);
        for (const object of chunkManager.regionMap.get(`${squareX},${squareY}`)?.objects ?? []) {
            const { objectId, x, y, level, orientation } = object;
            if (level !== MAZE_LEVEL) {
                continue;
            }
            const turned = orientation % 2 === 1;
            const [dx, dy] = FACES[orientation & 3];
            if (FLOOR_TRAPS[objectId]) {
                setTrap(FLOOR_TRAPS[objectId], object, [[x, y]]);
            } else if (objectId === WALL_SPIKES) {
                setTrap('wall-spikes', object, [[x + dx, y + dy]]);
            } else if (WALL_TRAPS[objectId]) {
                // Two tiles deep, the wall and the tile before it
                setTrap(WALL_TRAPS[objectId], object, [[x + Math.max(dx, 0), y + Math.max(dy, 0)]]);
            } else if (objectId === SPINNING_BLADES) {
                setTrap('spinning-blades', object, tilesOf(x, y, 3, 3));
            } else if (OBSTACLES[objectId]) {
                const [kind, width, deep] = OBSTACLES[objectId];
                const axis = turned ? 'x' : 'y';
                setObstacle(
                    { kind, object, axis, start: turned ? x : y, deep },
                    turned ? tilesOf(x, y, deep, width) : tilesOf(x, y, width, deep),
                );
            }
        }
    }
    return { traps, obstacles };
};

const mazeMap = (): MazeMap => (map ??= readMap());

export const trapsAt = ({ x, y }: Position): Trap[] => mazeMap().traps.get(keyOf(x, y)) ?? [];
export const obstacleAt = ({ x, y }: Position): Obstacle | undefined => mazeMap().obstacles.get(keyOf(x, y));

/** Which way along an obstacle a player is going who came from a tile: onward or back. */
export const wayAcross = ({ axis, start, deep }: Obstacle, from: Position, player: Player): 1 | -1 => {
    const came = from[axis];
    if (came < start) {
        return 1;
    }
    if (came >= start + deep) {
        return -1;
    }
    // Found on it, with nothing to say where from: the long way, whichever end they are at
    return player.position[axis] - start < deep / 2 ? 1 : -1;
};
