import type { WorldInstance } from '@engine/world/instances';
import { SearchFlags } from '@engine/world/map/search-flags';
import { searchMemory } from '@engine/world/map/search-memory';
import type { Position } from '@engine/world/position';

/** The area a walk that cannot reach its target goes as near to as it can: its south-west tile and its size. */
export interface TargetArea {
    x: number;
    y: number;
    width: number;
    length: number;
}

export type Route = { x: number; y: number }[];
type IsReached = (x: number, y: number) => boolean;

/** How far from the target's area the nearest tile a walk can reach is looked for (rsmod's alternative range). */
const NEAR_RANGE = 10;

/**
 * How far any search for a route goes, each way: the 128-tile square of rsmod's pathfinder, which Lost City's engine
 * routes with (DEFAULT_SEARCH_MAP_SIZE), and more than the client's 104-tile scene. Callers ask for as far as their
 * target is, which may be anywhere: a player who climbs out of a dungeon with a blow still in the air turns on the
 * monster, 6,400 tiles away, when it lands. A search that far goes through 160 million tiles while the world stands still.
 */
const MOST_SEARCHED = 64;
const LARGEST = MOST_SEARCHED * 2 + 1;

/** More than the world has tiles in a row, for a tile's own number. */
const TILES_ALONG = 1 << 16;
const keyOf = (x: number, y: number): number => x * TILES_ALONG + y;

/**
 * The steps a single tile may take, in the client's order, with the masks it tests each against: the tile stepped onto, and for a diagonal
 * the two tiles beside it on the way.
 */
const STEPS: readonly { dx: number; dy: number; mask: number; beside?: readonly [alongX: number, alongY: number] }[] = [
    { dx: -1, dy: 0, mask: 0x1280108 },
    { dx: 1, dy: 0, mask: 0x1280180 },
    { dx: 0, dy: -1, mask: 0x1280102 },
    { dx: 0, dy: 1, mask: 0x1280120 },
    { dx: -1, dy: -1, mask: 0x128010e, beside: [0x1280108, 0x1280102] },
    { dx: 1, dy: -1, mask: 0x1280183, beside: [0x1280180, 0x1280102] },
    { dx: -1, dy: 1, mask: 0x1280138, beside: [0x1280108, 0x1280120] },
    { dx: 1, dy: 1, mask: 0x12801e0, beside: [0x1280180, 0x1280120] },
];

/**
 * What a search writes down, used again by the next: fifty who follow somebody would otherwise ask for some twenty megabytes a tick. So only
 * the newest search may be asked anything.
 */
const memory = {
    cameFrom: new Int32Array(LARGEST * LARGEST),
    depth: new Int32Array(LARGEST * LARGEST),
    queue: new Int32Array(LARGEST * LARGEST),
    flags: searchMemory(LARGEST + 2),
};
let newest = 0;

/**
 * The ways from a tile over the map, breadth first as the client plans a click: a diagonal counts as one step. It goes as far as it is asked
 * about and no farther, and what it has found it keeps, so that one who asks for one thing after another pays for the map once.
 */
export class RouteSearch {
    private readonly nth = ++newest;
    private readonly size: number;
    private readonly lowestX: number;
    private readonly lowestY: number;
    private readonly start: number;
    private readonly flags: SearchFlags;
    /** The tiles found so far lie in the queue up to `tail`; those before `head` have been gone on from. */
    private head = 0;
    private tail = 1;

    public constructor(instance: WorldInstance, { x, y, level }: Position, searchRadius: number) {
        const radius = Math.min(searchRadius, MOST_SEARCHED);
        this.size = radius * 2 + 1;
        this.lowestX = x - radius;
        this.lowestY = y - radius;
        this.flags = new SearchFlags(instance, this.lowestX - 1, this.lowestY - 1, this.size + 2, level, memory.flags);
        this.start = this.indexOf(x, y);
        memory.cameFrom.fill(-1, 0, this.size * this.size);
        memory.cameFrom[this.start] = this.start;
        memory.depth[this.start] = 0;
        memory.queue[0] = this.start;
    }

    /** The way to the nearest tile that is accepted, other than the one it goes from. */
    public to(isReached: IsReached): Route | null {
        for (let nth = 1; this.has(nth); nth++) {
            const index = memory.queue[nth];
            if (isReached(this.xOf(index), this.yOf(index))) {
                return this.wayTo(index);
            }
        }
        return null;
    }

    /** The way to the first of the tiles that can be reached, in their own order and not by how near they are. */
    public toFirstOf(tiles: readonly Position[]): Route | null {
        const orders = new Map<number, number>();
        tiles.forEach(({ x, y }, order) => {
            const key = keyOf(x, y);
            if (!orders.has(key)) {
                orders.set(key, order);
            }
        });
        let first = Number.POSITIVE_INFINITY;
        let end = -1;
        for (let nth = 1; first !== 0 && orders.size !== 0 && this.has(nth); nth++) {
            const index = memory.queue[nth];
            const order = orders.get(keyOf(this.xOf(index), this.yOf(index)));
            if (order !== undefined && order < first) {
                first = order;
                end = index;
            }
        }
        return end === -1 ? null : this.wayTo(end);
    }

    /** As near to the area as it gets: to the reached tile within ten of it that is closest, the shortest way there among equals. */
    public near(area: TargetArea): Route | null {
        while (this.goesOn()) {
            // Everything there is to reach
        }
        const { cameFrom, depth } = memory;
        const lastX = area.x + area.width - 1;
        const lastY = area.y + area.length - 1;
        let best = -1;
        let bestCost = Number.POSITIVE_INFINITY;
        for (let x = area.x - NEAR_RANGE; x <= lastX + NEAR_RANGE; x++) {
            for (let y = area.y - NEAR_RANGE; y <= lastY + NEAR_RANGE; y++) {
                if (!this.isInside(x, y)) {
                    continue;
                }
                const index = this.indexOf(x, y);
                if (cameFrom[index] === -1) {
                    continue;
                }
                const dx = Math.max(area.x - x, x - lastX, 0);
                const dy = Math.max(area.y - y, y - lastY, 0);
                const cost = dx * dx + dy * dy;
                if (cost < bestCost || (cost === bestCost && depth[index] < depth[best])) {
                    best = index;
                    bestCost = cost;
                }
            }
        }
        return best === -1 ? null : this.wayTo(best);
    }

    /** Whether so many tiles besides the first can be reached, going on until there are or there is nowhere left to go. */
    private has(nth: number): boolean {
        while (nth >= this.tail && this.goesOn()) {
            // On to the next tile found
        }
        return nth < this.tail;
    }

    /** Finds the tiles beside the next one found; false when all of them have been gone on from. */
    private goesOn(): boolean {
        if (this.nth !== newest) {
            throw new Error('A search for a route was asked after a newer one had begun');
        }
        if (this.head >= this.tail) {
            return false;
        }
        const { cameFrom, depth, queue } = memory;
        const { flags } = this;
        const current = queue[this.head++];
        const x = this.xOf(current);
        const y = this.yOf(current);
        for (const { dx, dy, mask, beside } of STEPS) {
            const nextX = x + dx;
            const nextY = y + dy;
            if (!this.isInside(nextX, nextY)) {
                continue;
            }
            const next = this.indexOf(nextX, nextY);
            if (cameFrom[next] !== -1 || !flags.open(nextX, nextY, mask)) {
                continue;
            }
            if (beside && !(flags.cornerOpen(nextX, y, beside[0]) && flags.cornerOpen(x, nextY, beside[1]))) {
                continue;
            }
            cameFrom[next] = current;
            depth[next] = depth[current] + 1;
            queue[this.tail++] = next;
        }
        return true;
    }

    private wayTo(end: number): Route {
        const route: Route = [];
        for (let index = end; index !== this.start; index = memory.cameFrom[index]) {
            route.push({ x: this.xOf(index), y: this.yOf(index) });
        }
        return route.reverse();
    }

    private indexOf(x: number, y: number): number {
        return (x - this.lowestX) * this.size + (y - this.lowestY);
    }

    private xOf(index: number): number {
        return this.lowestX + Math.floor(index / this.size);
    }

    private yOf(index: number): number {
        return this.lowestY + (index % this.size);
    }

    private isInside(x: number, y: number): boolean {
        return x >= this.lowestX && x < this.lowestX + this.size && y >= this.lowestY && y < this.lowestY + this.size;
    }
}
