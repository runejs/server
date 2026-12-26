import { readFileSync } from 'fs';
import { relative } from 'path';
import { findObject } from '@engine/config/config-handler';
import type { Actor } from '@engine/world/actor/actor';
import { Pathfinding } from '@engine/world/actor/pathfinding';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';
import type { LandscapeObject } from '@runejs/filestore';
import { walk as filesUnder } from '../npc-combat-import';
import type { Tile } from './places';

/** An object where it stands for the player: a level down when it is over a bridge, as the chunk manager puts it. */
export interface PlacedObject {
    object: LandscapeObject;
    at: Tile;
}

const UNDERGROUND = 6400;
/** The world as the map has it, whatever stand-ins do to the one they are in: a door that swings open stands in the way beside it. */
const UNTOUCHED = new WorldInstance('walk');
/** The eight ways to step, diagonals too: some places are joined by one alone. */
const STEPS = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => [dx, dy])).filter(([dx, dy]) => dx !== 0 || dy !== 0);
const keyOf = (x: number, y: number, level: number): number => (level * 16384 + x) * 16384 + y;

/** Options that let a player through something, once they answer. */
const LETS_THROUGH =
    /^(open|enter|exit|go-?through|pass(-through)?|push|squeeze-(through|under|past)|climb-(over|through|under)|walk-through|pay-toll.*)$/;
const CLIMBS = /^(climb|climb-up|climb-down|go-up|go-down|walk-up|walk-down)$/;

/**
 * Every tile the content names: `new Position(3222, 3218)`, `x: 3222, y: 3218`, `[3222, 3218, 0]`, a spawn's
 * `"spawn_x"`. Teleports, stairs, voyages and quests land players on tiles written so, which is where the walk sets
 * out from. Some are not landings (an object's own tile), so the walk reaches a little too much, never too little.
 */
export const tilesNamedIn = (text: string): Tile[] => {
    const tiles: Tile[] = [];
    const add = (x: string, y: string, level?: string): void => {
        tiles.push({ x: Number(x), y: Number(y), level: Number(level ?? 0) });
    };
    for (const [, x, y, level] of text.matchAll(/\(\s*(\d{4}),\s*(\d{4,5})(?:,\s*([0-3]))?\s*\)/g)) {
        add(x, y, level);
    }
    for (const [, x, y, level] of text.matchAll(/\[\s*(\d{4}),\s*(\d{4,5})(?:,\s*([0-3]))?\s*\]/g)) {
        add(x, y, level);
    }
    for (const [, x, y, level] of text.matchAll(/"?x"?:\s*(\d{4}),\s*"?y"?:\s*(\d{4,5})(?:,\s*"?level"?:\s*([0-3]))?/g)) {
        add(x, y, level);
    }
    return tiles;
};

/** Data whose number pairs are colours, models and prices, not tiles, and spawns, which are where an NPC or item is. */
const NOT_LANDINGS = /npc|item|shop|music|registry|widget|sound|sequence/;

export const landings = (plugins: string, config: string): Tile[] =>
    [
        ...filesUnder(plugins, '.ts').filter(file => !/\.test\.ts$/.test(file)),
        ...filesUnder(config, '.json').filter(file => !NOT_LANDINGS.test(relative(config, file))),
    ].flatMap(file => tilesNamedIn(readFileSync(file, 'utf8')));

/**
 * The tiles players can get to, by the engine's own collision map: on foot from every landing, through whatever lets
 * them through, and up and down what they can climb (the same tile a level away, or a cellar 6400 tiles north). It
 * takes no account of what a door or a climb asks for (a quest, a level, a key), and does not walk in instances.
 */
export class Reach {
    private readonly reached = new Set<number>();

    public constructor(
        private readonly world: World,
        /** Every placed object with the options that answer, in lower case. */
        placed: { placed: PlacedObject; answered: string[] }[],
        from: Tile[],
    ) {
        for (const { placed: each, answered } of placed) {
            if (answered.some(option => LETS_THROUGH.test(option))) {
                const { x, y, level } = each.at;
                this.world.chunkManager.getChunkForWorldPosition(new Position(x, y, level)).collisionMap.markGameObject(each.object, false);
            }
        }
        const climbs = placed.filter(({ answered }) => answered.some(option => CLIMBS.test(option)));
        this.flood(from);
        const climbed = new Set<PlacedObject>();
        for (let more = true; more; ) {
            more = false;
            for (const { placed: each, answered } of climbs) {
                if (climbed.has(each)) {
                    continue;
                }
                const beside = this.besides(each).filter(tile => this.has(tile));
                if (!beside.length) {
                    continue;
                }
                climbed.add(each);
                const up = answered.some(option => /up|^climb$/.test(option));
                const down = answered.some(option => /down|^climb$/.test(option));
                const ends = beside.flatMap(({ x, y, level }) => [
                    ...(up
                        ? [
                              { x, y, level: level + 1 },
                              { x, y: y - UNDERGROUND, level },
                          ]
                        : []),
                    ...(down
                        ? [
                              { x, y, level: level - 1 },
                              { x, y: y + UNDERGROUND, level },
                          ]
                        : []),
                ]);
                more = this.flood(ends) || more;
            }
        }
    }

    public get size(): number {
        return this.reached.size;
    }

    public has({ x, y, level }: Tile): boolean {
        return this.reached.has(keyOf(x, y, level));
    }

    /** The map squares it comes to, or comes within so many tiles of: `50,50`. */
    public squares(within = 0): Set<string> {
        const squares = new Set<string>();
        for (const key of this.reached) {
            const [x, y] = [Math.floor(key / 16384) % 16384, key % 16384];
            for (const dx of [-within, within]) {
                for (const dy of [-within, within]) {
                    squares.add(`${(x + dx) >> 6},${(y + dy) >> 6}`);
                }
            }
        }
        return squares;
    }

    /** Goes on from these tiles too, and says whether that reached anything new. */
    public goOnFrom(tiles: Tile[]): boolean {
        return this.flood(tiles);
    }

    /** Takes an object out of the way, a door that has opened, and goes on through where it stood. */
    public goOnThrough(placed: PlacedObject): boolean {
        const { x, y, level } = placed.at;
        this.world.chunkManager.getChunkForWorldPosition(new Position(x, y, level)).collisionMap.markGameObject(placed.object, false);
        return this.flood(
            [],
            this.besides(placed).filter(tile => this.has(tile)),
        );
    }

    /** Whether a player can stand on or beside it. */
    public reaches(placed: PlacedObject): boolean {
        return this.besides(placed).some(tile => this.has(tile));
    }

    /** Whether a player gets within so many tiles of it. */
    public comesWithin({ x, y, level }: Tile, by: number): boolean {
        for (let dx = -by; dx <= by; dx++) {
            for (let dy = -by; dy <= by; dy++) {
                if (this.has({ x: x + dx, y: y + dy, level })) {
                    return true;
                }
            }
        }
        return false;
    }

    /** The tiles around it, its own among them. */
    public besides({ object, at }: PlacedObject): Tile[] {
        const { sizeX = 1, sizeY = 1 } = findObject(object.objectId)?.rendering ?? {};
        const turned = object.orientation % 2 === 1;
        const [width, length] = turned ? [sizeY || 1, sizeX || 1] : [sizeX || 1, sizeY || 1];
        const tiles: Tile[] = [];
        for (let x = at.x - 1; x <= at.x + width; x++) {
            for (let y = at.y - 1; y <= at.y + length; y++) {
                tiles.push({ x, y, level: at.level });
            }
        }
        return tiles;
    }

    /** Ground there is: a map square the cache has, and above the ground, a tile with a floor. */
    private isGround({ x, y, level }: Tile): boolean {
        if (level < 0 || level > 3 || x < 0 || y < 0) {
            return false;
        }
        const { chunkManager } = this.world;
        chunkManager.registerMapRegion(x >> 6, y >> 6);
        const map = chunkManager.regionMap.get(`${x >> 6},${y >> 6}`)?.mapFile;
        return !!map && (level === 0 || !!map.tileUnderlayIds[level][x & 63][y & 63] || !!map.tileOverlayIds[level][x & 63][y & 63]);
    }

    /** Walks on from these tiles, and from any reached before whose surroundings have changed. */
    private flood(from: Tile[], again: Tile[] = []): boolean {
        const pathfinding = new Pathfinding({ size: 1, stoppedByFlags: 0, instance: UNTOUCHED } as unknown as Actor);
        const queue: Tile[] = [...again];
        const visit = (tile: Tile): void => {
            const key = keyOf(tile.x, tile.y, tile.level);
            if (!this.reached.has(key) && this.isGround(tile)) {
                this.reached.add(key);
                queue.push(tile);
            }
        };
        const before = this.reached.size;
        for (const tile of from) {
            if (this.isGround(tile) && !this.world.chunkManager.getTile(new Position(tile.x, tile.y, tile.level)).blocked) {
                visit(tile);
            }
        }
        while (queue.length) {
            const { x, y, level } = queue.pop()!;
            const here = new Position(x, y, level);
            for (const [dx, dy] of STEPS) {
                const next = { x: x + dx, y: y + dy, level };
                if (!this.has(next) && pathfinding.canStep(here, new Position(next.x, next.y, level))) {
                    visit(next);
                }
            }
        }
        return this.reached.size > before;
    }
}
