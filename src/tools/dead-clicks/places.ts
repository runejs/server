import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/** How busy ground is, busiest first: the order the register lists its groups in. */
export const TIERS = ['F2P town', 'F2P', "members' town", 'members'] as const;
export type Tier = (typeof TIERS)[number];

export interface Tile {
    x: number;
    y: number;
    level: number;
}

interface Label extends Tile {
    name: string;
    size: number;
}

/** Dungeons and cellars lie this far north of the ground above them. */
const UNDERGROUND = 6400;
/** How far from the middle of a town still counts as in it. */
const TOWN_RADIUS = 48;
/** A label further off than this says nothing about a tile. */
const NEAR_LABEL = 96;

/** The map labels that name a town, by the name the label gives it. */
const TOWNS = new Set(
    [
        ['Lumbridge', 'Varrock', 'Al Kharid', 'Falador', 'Port Sarim', 'Draynor Village', 'Edgeville', 'Barbarian Village', 'Rimmington'],
        ['Tutorial Island', 'Brimhaven', 'Tai Bwo Wannai', 'Shilo Village', 'Taverley', 'Catherby', 'Camelot Castle', "Seers's Village"],
        ['East Ardougne', 'West Ardougne', 'Tree Gnome Stronghold', 'Grand Tree', 'Port Khazard', 'Yanille', 'Entrana', 'Hemenster'],
    ].flat(),
);

/**
 * Where a tile is, from a Lost City map folder: `free2play.csv`, its list of the 8 by 8 zones that are free to play,
 * and `labels.txt`, the world map's labels. The free zones are Lost City's own work, not Jagex data: near a border,
 * check.
 */
export class Places {
    private readonly free = new Set<string>();
    private readonly labels: Label[] = [];

    public constructor(maps: string) {
        const zones = join(maps, 'free2play.csv');
        const labels = join(maps, 'labels.txt');
        if (!existsSync(zones) || !existsSync(labels)) {
            throw new Error(`${maps} has no free2play.csv and labels.txt.`);
        }
        for (const line of readFileSync(zones, 'utf8').split(/\r?\n/)) {
            const match = line.match(/^\d+_(\d+)_(\d+)_(\d+)_(\d+)$/);
            if (match) {
                const [, squareX, squareY, x, y] = match.map(Number);
                this.free.add(`${(squareX * 64 + x) >> 3},${(squareY * 64 + y) >> 3}`);
            }
        }
        for (const line of readFileSync(labels, 'utf8').split(/\r?\n/)) {
            const match = line.match(/^=(.+),(\d+),(\d+),(\d+)$/);
            if (match) {
                this.labels.push({
                    name: match[1].replace(/\//g, ' '),
                    x: Number(match[2]),
                    y: Number(match[3]),
                    level: 0,
                    size: Number(match[4]),
                });
            }
        }
    }

    public isFree({ x, y }: Tile): boolean {
        return this.free.has(`${x >> 3},${y >> 3}`);
    }

    public tierOf(tile: Tile): Tier {
        const town = tile.y < UNDERGROUND && this.nearest(tile, label => TOWNS.has(label.name), TOWN_RADIUS) !== null;
        if (this.isFree(tile)) {
            return town ? 'F2P town' : 'F2P';
        }
        return town ? "members' town" : 'members';
    }

    /** A place's name for people: the town it is in, else the nearest label, else its map square. */
    public nameOf(tile: Tile): string {
        const under = tile.y >= UNDERGROUND;
        const above = under ? { ...tile, y: tile.y - UNDERGROUND } : tile;
        const label =
            this.nearest(above, label => TOWNS.has(label.name), TOWN_RADIUS) ?? this.nearest(above, label => label.size < 2, NEAR_LABEL);
        if (!label) {
            return `square ${tile.x >> 6}_${tile.y >> 6}`;
        }
        return under ? `under ${label.name}` : label.name;
    }

    private nearest({ x, y }: Tile, wanted: (label: Label) => boolean, within: number): Label | null {
        let best: Label | null = null;
        let distance = within + 1;
        for (const label of this.labels) {
            const away = Math.max(Math.abs(label.x - x), Math.abs(label.y - y));
            if (away < distance && wanted(label)) {
                best = label;
                distance = away;
            }
        }
        return best;
    }
}
