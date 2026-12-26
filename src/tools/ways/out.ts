import { join } from 'path';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import { objectOptions } from '../dead-clicks/dead';
import type { Tile } from '../dead-clicks/places';
import { type PlacedObject, Reach } from '../dead-clicks/walk';
import type { Journey } from './journey';
import { type Landing, toTile } from './landings';
import { isWay } from './options';
import { type Outcome, Traveller, type Way } from './traveller';

/** Where nobody gets out of, by the reason why that is so: any tile of each place. */
export const NO_WAY_OUT = join('src', 'tools', 'ways', 'no-way-out.json');
export type ShutIn = Record<string, [x: number, y: number, level: number][]>;

type Edge = readonly [from: number, to: number];
const LUMBRIDGE: Tile = { x: 3222, y: 3222, level: 0 };
/** Smaller ones are the tops of things one is set down on. */
const LEAST_TILES = 4;
/** From how far off a way is tried that nobody can stand beside: as far as the game's own clicks from a distance reach. */
const FROM_AFAR = 10;
/** How often all that can be clicked is tried, for places it has opened, and because some ways are slipped on: a rock slide, a ledge. */
const ROUNDS = 3;

/** Which of the places have no chain of ways that leads home. */
export const neverHome = (places: number, ways: Edge[], home: number): number[] => {
    const into = new Map<number, number[]>();
    ways.forEach(([from, to]) => into.set(to, [...(into.get(to) ?? []), from]));
    const gets = new Set([home]);
    for (const next = [home]; next.length; ) {
        for (const from of into.get(next.pop()!) ?? []) {
            if (!gets.has(from)) {
                gets.add(from);
                next.push(from);
            }
        }
    }
    return Array.from({ length: places }, (_, place) => place).filter(place => !gets.has(place));
};

/** Those that lead into one another, taken together: a maze, a dungeon of many floors. */
export const together = (places: number[], ways: Edge[]): number[][] => {
    const beside = new Map(places.map(place => [place, [] as number[]]));
    for (const [from, to] of ways) {
        if (beside.has(from) && beside.has(to)) {
            beside.get(from)!.push(to);
            beside.get(to)!.push(from);
        }
    }
    const seen = new Set<number>();
    return places.flatMap(place => {
        if (seen.has(place)) {
            return [];
        }
        const group = [place];
        seen.add(place);
        for (const one of group) {
            for (const other of beside.get(one)!) {
                if (!seen.has(other)) {
                    seen.add(other);
                    group.push(other);
                }
            }
        }
        return [group];
    });
};

/** A way from every ground that has the tile it is taken from: two may lie over one another, where one steps from the one into the other and not back. */
export const leadsFromEach = (grounds: Pick<Reach, 'has'>[], from: Tile, to: number): Edge[] =>
    grounds.flatMap((ground, id): Edge[] => (id !== to && ground.has(from) ? [[id, to]] : []));

/** A place, or several that lead into one another, from which no way that was tried leads home. */
export interface Trap {
    at: Tile;
    tiles: number;
    inBy: string[];
    has: (tile: Tile) => boolean;
}

const wordsOf = ({ x, y, level }: Tile): string => `${x}, ${y}, ${level}`;

/**
 * Where a player gets into, by a way or as the content sets them down, and no way tried leads out again: the flooded chamber of the Haunted
 * Mine, whose lift nobody could stand beside, or the strip behind the Gnome Stronghold's wall that its rocks set them down in. Every piece
 * of ground is a place; the journey's ways lead from one to another. From where none leads home, whatever answers a click is clicked, by any
 * name, and the ways that nobody can stand beside are clicked from afar.
 */
export const trapsOf = async (
    world: World,
    driver: ManualTickDriver,
    { reach, placed, gone }: Pick<Journey, 'reach' | 'placed' | 'gone'>,
    landings: Landing[],
): Promise<Trap[]> => {
    const grounds: { at: Tile; reach: Reach }[] = [];
    const ways: Edge[] = [];
    const inBy = new Map<number, Set<string>>();
    const groundOf = (at: Tile): number => {
        const known = grounds.findIndex(ground => ground.reach.has(at));
        if (known >= 0) {
            return known;
        }
        const own = new Reach(world, [], [at]);
        // Set down on something, or over an edge that is stepped one way: off it, and not back
        grounds.forEach((ground, id) => own.has(ground.at) && ways.push([grounds.length, id]));
        return grounds.push({ at, reach: own }) - 1;
    };
    const leads = (from: Tile, ends: Tile[], by: string): void => {
        groundOf(from);
        for (const end of ends) {
            const to = groundOf(end);
            for (const edge of leadsFromEach(
                grounds.map(ground => ground.reach),
                from,
                to,
            )) {
                ways.push(edge);
                inBy.set(to, (inBy.get(to) ?? new Set()).add(by));
            }
        }
    };
    const home = groundOf(LUMBRIDGE);
    for (const { way, name, ends } of gone) {
        leads(way.from, ends, `${name}: ${way.option}, from ${wordsOf(way.from)}`);
    }
    for (const { at, from, in: file } of landings) {
        const corners = (from ?? []).map(toTile).filter(corner => reach.has(corner));
        (corners.length ? corners : [LUMBRIDGE]).forEach(corner => leads(corner, at.map(toTile), `set down there by ${file}`));
    }

    const optionsOf = objectOptions();
    const bySquare = new Map<string, PlacedObject[]>();
    for (const each of placed) {
        const square = `${each.at.x >> 6},${each.at.y >> 6}`;
        const there = bySquare.get(square) ?? [];
        bySquare.set(square, there);
        there.push(each);
    }
    const traveller = new Traveller(world, driver);
    const tries = async (clicks: Way[]): Promise<void> => {
        const outcomes: Outcome[] = await traveller.try(clicks);
        outcomes.forEach(({ ends }, index) => leads(clicks[index].from, ends, clicks[index].option));
    };
    /** From within so many tiles, nearest first. */
    const near = ({ at }: PlacedObject, ground: Reach, by: number): Tile | undefined => {
        for (let off = 1; off <= by; off++) {
            for (let dx = -off; dx <= off; dx++) {
                for (let dy = -off; dy <= off; dy++) {
                    const tile = { x: at.x + dx, y: at.y + dy, level: at.level };
                    if (Math.max(Math.abs(dx), Math.abs(dy)) === off && ground.has(tile)) {
                        return tile;
                    }
                }
            }
        }
        return undefined;
    };
    for (let round = 0; round < ROUNDS; round++) {
        const lost = neverHome(grounds.length, ways, home);
        const clicks = lost.flatMap(id => {
            const ground = grounds[id].reach;
            const about = [...ground.squares(FROM_AFAR)].flatMap(square => bySquare.get(square) ?? []);
            return about.flatMap(each => {
                const beside = ground.reaches(each) ? ground.besides(each).find(tile => ground.has(tile)) : undefined;
                const from = beside ?? near(each, ground, FROM_AFAR);
                if (!from) {
                    return [];
                }
                return optionsOf(each.object, each.at)
                    .filter(({ option, answer, name }) => answer !== 'never' && (beside || isWay(option, name)))
                    .map(({ option }): Way => ({ from, option, placed: each }));
            });
        });
        if (!clicks.length) {
            break;
        }
        await tries(clicks);
    }
    const lost = neverHome(grounds.length, ways, home).filter(id => inBy.has(id) && grounds[id].reach.size >= LEAST_TILES);
    return together(lost, ways).map(ids => ({
        at: grounds[ids[0]].at,
        tiles: ids.reduce((sum, id) => sum + grounds[id].reach.size, 0),
        inBy: ids.flatMap(id => [...(inBy.get(id) ?? [])]),
        has: tile => ids.some(id => grounds[id].reach.has(tile)),
    }));
};

/** The traps that nobody has given a reason for. */
export const trapsWithoutReason = (traps: Trap[], known: ShutIn): Trap[] => {
    const tiles = Object.values(known).flat().map(toTile);
    return traps.filter(({ has }) => !tiles.some(has));
};

/** The reasons whose place has a way out by now, or is no place any more. */
export const reasonsGone = (traps: Trap[], known: ShutIn): string[] =>
    Object.entries(known).flatMap(([reason, corners]) =>
        corners
            .map(toTile)
            .filter(tile => !traps.some(({ has }) => has(tile)))
            .map(tile => `${reason}: ${wordsOf(tile)}`),
    );
