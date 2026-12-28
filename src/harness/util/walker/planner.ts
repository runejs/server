import { findObject } from '@engine/config/config-handler';
import type { Actor } from '@engine/world/actor/actor';
import { Pathfinding } from '@engine/world/actor/pathfinding';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';
import type { LandscapeObject } from '@runejs/filestore';

export interface Tile {
    x: number;
    y: number;
}
export interface Step extends Tile {
    /** The door that has to be opened to come onto this tile. */
    door?: LandscapeObject;
}

const DOOR = /door|gate|railing|curtain/i;
const DOOR_COST = 6;
const MOST_TILES = 600_000;
export const keyOf = (x: number, y: number): number => x * 16384 + y;
const DIAGONAL_WALL = 9;

/** A way over the whole map as a player with a map finds it: round what stands there, through every door that opens. */
export class Planner {
    private readonly doors = new Map<string, LandscapeObject[]>();
    private readonly known = new Set<string>();
    /** Doors found to stay shut, by their tile. */
    public readonly shut = new Set<string>();
    /** Tiles found not to be walked on, whatever the map says. */
    public readonly blocked = new Set<number>();
    private readonly feet = new Pathfinding({
        size: 1,
        stoppedByFlags: 0,
        instance: new WorldInstance('harness-planner'),
    } as unknown as Actor);

    public constructor(private readonly world: World) {}

    public plan(from: Tile & { level: number }, to: Tile, near: number, most = MOST_TILES): Step[] {
        const level = from.level;
        const far = (x: number, y: number) => Math.max(Math.abs(x - to.x), Math.abs(y - to.y));
        const cost = new Map<number, number>([[keyOf(from.x, from.y), 0]]);
        const came = new Map<number, { from: number; step: Step }>();
        const buckets: Tile[][] = [];
        const push = (tile: Tile, at: number): void => {
            const n = Math.floor(at + far(tile.x, tile.y));
            (buckets[n] ??= []).push(tile);
        };
        push(from, 0);
        const done = new Set<number>();
        for (let n = 0; n < buckets.length; n++) {
            while (buckets[n]?.length) {
                const { x, y } = buckets[n].pop()!;
                const key = keyOf(x, y);
                if (done.has(key)) {
                    continue;
                }
                done.add(key);
                if (far(x, y) <= near) {
                    return this.back(came, key);
                }
                if (done.size > most) {
                    throw new Error(`No way from ${from.x},${from.y} to ${to.x},${to.y} within ${most} tiles`);
                }
                for (let dx = -1; dx <= 1; dx++) {
                    for (let dy = -1; dy <= 1; dy++) {
                        if ((!dx && !dy) || done.has(keyOf(x + dx, y + dy))) {
                            continue;
                        }
                        const next = { x: x + dx, y: y + dy };
                        if (this.blocked.has(keyOf(next.x, next.y)) || !this.isGround(next, level)) {
                            continue;
                        }
                        let door: LandscapeObject | undefined;
                        if (!this.feet.canStep(new Position(x, y, level), new Position(next.x, next.y, level))) {
                            door = dx && dy ? undefined : this.doorBetween({ x, y }, next, level);
                            if (!door || this.shut.has(`${door.x},${door.y}`)) {
                                continue;
                            }
                        }
                        const total = cost.get(key)! + 1 + (dx && dy ? 0.01 : 0) + (door ? DOOR_COST : 0);
                        const nextKey = keyOf(next.x, next.y);
                        if (total < (cost.get(nextKey) ?? Infinity)) {
                            cost.set(nextKey, total);
                            came.set(nextKey, { from: key, step: { ...next, door } });
                            push(next, total);
                        }
                    }
                }
            }
        }
        throw new Error(`No way on foot from ${from.x},${from.y},${level} to ${to.x},${to.y}`);
    }

    private back(came: Map<number, { from: number; step: Step }>, end: number): Step[] {
        const steps: Step[] = [];
        for (let at = came.get(end); at; at = came.get(at.from)) {
            steps.push(at.step);
        }
        return steps.reverse();
    }

    private isGround({ x, y }: Tile, level: number): boolean {
        const square = `${x >> 6},${y >> 6}`;
        const { chunkManager } = this.world;
        if (!this.known.has(square)) {
            this.known.add(square);
            chunkManager.registerMapRegion(x >> 6, y >> 6);
            for (const object of chunkManager.regionMap.get(square)?.objects ?? []) {
                const { name, options } = findObject(object.objectId) ?? {};
                if (DOOR.test(name ?? '') && options?.some(option => /^(open|pay-toll.*)$/i.test(option ?? ''))) {
                    const key = `${object.x},${object.y},${object.level}`;
                    this.doors.set(key, [...(this.doors.get(key) ?? []), object]);
                }
            }
        }
        const map = chunkManager.regionMap.get(square)?.mapFile;
        return !!map && (level === 0 || !!map.tileUnderlayIds[level][x & 63][y & 63] || !!map.tileOverlayIds[level][x & 63][y & 63]);
    }

    private doorBetween(one: Tile, other: Tile, level: number): LandscapeObject | undefined {
        // West, north, east, south
        const side = other.x < one.x ? 0 : other.y > one.y ? 1 : other.x > one.x ? 2 : 3;
        const on = (tile: Tile, wall: number) =>
            this.doors
                .get(`${tile.x},${tile.y},${level}`)
                ?.find(({ type, orientation }) => type >= DIAGONAL_WALL || (orientation & 3) === wall);
        return on(one, side) ?? on(other, (side + 2) % 4);
    }
}
