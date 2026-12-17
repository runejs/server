import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { SongKeySchema, type Song } from '@engine/config/song-registry';
import { type ModSource, namedKeyProblem } from '@engine/mods/content';
import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';
import { z } from 'zod';

/**
 * Where songs play, finer than a map region: a song for one floor of a region, and music areas (a box or a polygon,
 * on one floor or every floor) inside a region. What plays on a tile, first match wins:
 *
 * 1. the smallest music area holding the tile (of two the same size, the one declared later: a mod's after the game's)
 * 2. the song for the tile's region and floor
 * 3. the region's song (musicRegions.json)
 *
 * The game's places are in data/config/music/musicAreas.json, a mod's in its config/music-areas/*.json, both in this
 * shape. Songs are named by key, the game's as rs:<name>.
 */

const LevelSchema = z.number().int().min(0).max(3);

const PlaneSchema = z
    .object({
        // What the place is, for logs and problems
        name: z.string().min(1),
        song: SongKeySchema,
        region: z.number().int().min(0).max(0xffff),
        level: LevelSchema,
    })
    .strict();

const BoxSchema = z
    .object({
        x: z.number().int(),
        y: z.number().int(),
        w: z.number().int().positive(),
        h: z.number().int().positive(),
    })
    .strict();

const AreaSchema = z
    .object({
        name: z.string().min(1),
        song: SongKeySchema,
        // A box of tiles: w east from x, h north from y
        box: BoxSchema.optional(),
        // A polygon's corners in tile coordinates (a corner at x is the west edge of tile x): it holds the tiles
        // whose centres lie inside it
        polygon: z
            .array(z.tuple([z.number(), z.number()]))
            .min(3)
            .optional(),
        // The floor, or every floor without one
        level: LevelSchema.optional(),
    })
    .strict()
    .refine(area => (area.box === undefined) !== (area.polygon === undefined), 'an area has a box or a polygon, not both');

export const MusicPlacesFileSchema = z
    .object({
        planes: z.array(PlaneSchema).default([]),
        areas: z.array(AreaSchema).default([]),
    })
    .strict();

export type MusicPlacesFile = z.infer<typeof MusicPlacesFileSchema>;

/** A music area as the server holds it: the boxes that make up its tiles. */
export interface MusicArea {
    name: string;
    song: Song;
    boxes: Area[];
    // How many tiles it holds on one floor: the smaller of two overlapping areas is heard
    tiles: number;
    // Declaration order: of two the same size, the later is heard
    order: number;
}

const regionOf = (x: number, y: number): number => ((x >> 6) << 8) | (y >> 6);

/**
 * The tiles whose centres lie inside a polygon (even-odd, so a ring inside another cuts a hole), as boxes: each row's
 * runs of tiles, a run carried on north while the rows above repeat it.
 */
export const polygonBoxes = (corners: [number, number][], level?: number): Area[] => {
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    const inside = (px: number, py: number): boolean => {
        let hit = false;
        for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
            const [x1, y1] = corners[i];
            const [x2, y2] = corners[j];
            if (y1 > py !== y2 > py && px < ((x2 - x1) * (py - y1)) / (y2 - y1) + x1) {
                hit = !hit;
            }
        }
        return hit;
    };
    const boxes: Area[] = [];
    // Runs still open, by "x,w": the box being carried north
    let open = new Map<string, Area>();
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
        const runs: [number, number][] = [];
        let start: number | null = null;
        for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)) + 1; x++) {
            const filled = inside(x + 0.5, y + 0.5);
            if (filled && start === null) {
                start = x;
            } else if (!filled && start !== null) {
                runs.push([start, x - start]);
                start = null;
            }
        }
        const next = new Map<string, Area>();
        for (const [x, w] of runs) {
            const key = `${x},${w}`;
            const carried = open.get(key);
            if (carried) {
                carried.h++;
                next.set(key, carried);
                open.delete(key);
            } else {
                const box: Area = level === undefined ? { x, y, w, h: 1 } : { x, y, w, h: 1, level };
                boxes.push(box);
                next.set(key, box);
            }
        }
        open = next;
    }
    return boxes;
};

export class MusicPlaces {
    // The areas reaching into each region, so a lookup only tests those
    private readonly areasByRegion = new Map<number, MusicArea[]>();
    private readonly planeSongs = new Map<string, Song>();

    public constructor(
        private readonly regionSongs: Map<number, number>,
        planes: { region: number; level: number; song: Song }[],
        public readonly areas: MusicArea[],
    ) {
        for (const plane of planes) {
            this.planeSongs.set(`${plane.region}_${plane.level}`, plane.song);
        }
        for (const area of areas) {
            const regions = new Set<number>();
            for (const box of area.boxes) {
                for (let x = box.x >> 6; x <= (box.x + box.w - 1) >> 6; x++) {
                    for (let y = box.y >> 6; y <= (box.y + box.h - 1) >> 6; y++) {
                        regions.add((x << 8) | y);
                    }
                }
            }
            for (const region of regions) {
                this.areasByRegion.set(region, [...(this.areasByRegion.get(region) ?? []), area]);
            }
        }
    }

    /** The song id that plays on a tile, or null for none. */
    public songIdAt(position: Position): number | null {
        const region = regionOf(position.x, position.y);
        let heard: MusicArea | null = null;
        for (const area of this.areasByRegion.get(region) ?? []) {
            if (!area.boxes.some(box => areaContains(box, position))) {
                continue;
            }
            if (!heard || area.tiles < heard.tiles || (area.tiles === heard.tiles && area.order > heard.order)) {
                heard = area;
            }
        }
        if (heard) {
            return heard.song.id;
        }
        const plane = this.planeSongs.get(`${region}_${position.level}`);
        if (plane) {
            return plane.id;
        }
        return this.regionSongs.get(region) ?? null;
    }

    /**
     * The boxes whose edges can change what plays: every area's, and the whole of each region with a floor of its own,
     * on that floor. Stepping across one of these is the only step within a region that can change the song.
     */
    public edges(): Area[] {
        const planes = [...this.planeSongs.keys()].map(key => {
            const [region, level] = key.split('_').map(Number);
            return { x: (region >> 8) << 6, y: (region & 0xff) << 6, w: 64, h: 64, level };
        });
        return [...this.areas.flatMap(area => area.boxes), ...planes];
    }
}

/**
 * Builds the places from the game's file and every mod's: a song must exist and be a song, and a mod names only songs
 * it can see. Reasons come back with the places, every one at once.
 */
export const loadMusicPlaces = (
    gameFile: MusicPlacesFile,
    modSources: ModSource[],
    findSong: (key: string) => Song | null,
    regionSongs: Map<number, number>,
): { places: MusicPlaces; problems: string[] } => {
    const problems: string[] = [];
    const planes: { region: number; level: number; song: Song }[] = [];
    const areas: MusicArea[] = [];
    const planeSetBy = new Map<string, string>();

    const take = (file: MusicPlacesFile, owner: string, source: ModSource | null): void => {
        const songOf = (key: string, place: string): Song | null => {
            const problem = source ? namedKeyProblem(source, key, `its music place ${place}`) : null;
            if (problem) {
                problems.push(problem);
                return null;
            }
            const song = findSong(key);
            if (song?.archive !== 'song') {
                problems.push(`${owner}'s music place ${place} names ${key}, which is no song`);
                return null;
            }
            return song;
        };
        for (const plane of file.planes) {
            const song = songOf(plane.song, plane.name);
            const key = `${plane.region}_${plane.level}`;
            if (planeSetBy.has(key)) {
                problems.push(`${owner}'s ${plane.name} and ${planeSetBy.get(key)} both set region ${plane.region}, floor ${plane.level}`);
                continue;
            }
            planeSetBy.set(key, `${owner}'s ${plane.name}`);
            if (song) {
                planes.push({ region: plane.region, level: plane.level, song });
            }
        }
        for (const area of file.areas) {
            const song = songOf(area.song, area.name);
            const boxes = area.box
                ? [area.level === undefined ? { ...area.box } : { ...area.box, level: area.level }]
                : polygonBoxes(area.polygon!, area.level);
            if (!boxes.length) {
                problems.push(`${owner}'s music area ${area.name} holds no tiles`);
                continue;
            }
            if (song) {
                areas.push({
                    name: area.name,
                    song,
                    boxes,
                    tiles: boxes.reduce((sum, box) => sum + box.w * box.h, 0),
                    order: areas.length,
                });
            }
        }
    };

    take(gameFile, 'the game', null);
    for (const source of modSources) {
        for (const file of readdirSync(source.dir)
            .filter(name => name.endsWith('.json'))
            .sort()) {
            const parsed = MusicPlacesFileSchema.safeParse(JSON.parse(readFileSync(join(source.dir, file), 'utf8')));
            if (!parsed.success) {
                problems.push(
                    ...parsed.error.issues.map(
                        issue => `${source.namespace}'s music places (${file}): ${issue.path.join('.') || '(file)'}: ${issue.message}`,
                    ),
                );
                continue;
            }
            take(parsed.data, source.namespace, source);
        }
    }
    return { places: new MusicPlaces(regionSongs, planes, areas), problems };
};
