import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { type Song, SongRegistry } from '@engine/config/song-registry';
import type { ModSource } from '@engine/mods/content';
import { Position } from '@engine/world/position';
import { MusicPlacesFileSchema, loadMusicPlaces, polygonBoxes } from './music-places';

const song = (key: string, id: number, archive: Song['archive'] = 'song'): Song => ({ key, id, name: key, archive });

describe('music places', () => {
    const songs: Record<string, Song> = {
        'rs:region_song': song('rs:region_song', 1),
        'rs:floor_song': song('rs:floor_song', 2),
        'rs:big_area': song('rs:big_area', 3),
        'rs:small_area': song('rs:small_area', 4),
        'rs:same_size': song('rs:same_size', 5),
        'rs:jingle_9': song('rs:jingle_9', 9, 'jingle'),
        'promises:theme': song('promises:theme', 700),
        'other:theme': song('other:theme', 701),
    };
    const findSong = (key: string): Song | null => songs[key] ?? null;
    // Region 12850 (3200-3263, 3200-3263) plays song 1
    const regions = new Map([[12850, 1]]);
    const at = (x: number, y: number, level = 0): Position => new Position(x, y, level);

    let dir: string;
    const source = (namespace: string, file: object, visible = ['rs', namespace]): ModSource => {
        const sourceDir = join(dir, namespace);
        mkdirSync(sourceDir, { recursive: true });
        writeFileSync(join(sourceDir, 'places.json'), JSON.stringify(file));
        return { namespace, dir: sourceDir, visible: new Set(visible) };
    };
    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'music-places-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    describe('what plays on a tile', () => {
        const { places, problems } = loadMusicPlaces(
            MusicPlacesFileSchema.parse({
                planes: [{ name: 'upstairs', song: 'rs:floor_song', region: 12850, level: 1 }],
                areas: [
                    { name: 'big', song: 'rs:big_area', box: { x: 3210, y: 3210, w: 20, h: 20 } },
                    { name: 'small', song: 'rs:small_area', box: { x: 3215, y: 3215, w: 5, h: 5 } },
                    { name: 'ground floor nook', song: 'rs:small_area', box: { x: 3240, y: 3240, w: 4, h: 4 }, level: 0 },
                ],
            }),
            [],
            findSong,
            regions,
        );

        it('loads without problems', () => expect(problems).toEqual([]));

        it("plays the region's song where nothing finer is set", () => {
            expect(places.songIdAt(at(3200, 3200))).toBe(1);
            expect(places.songIdAt(at(3000, 3000))).toBeNull();
        });

        it("plays a floor's own song on that floor, over the region's", () => {
            expect(places.songIdAt(at(3200, 3200, 1))).toBe(2);
            expect(places.songIdAt(at(3200, 3200, 2))).toBe(1);
        });

        it("plays a music area's song over the floor's and the region's, on every floor unless it names one", () => {
            expect(places.songIdAt(at(3210, 3210))).toBe(3);
            expect(places.songIdAt(at(3210, 3210, 1))).toBe(3);
            expect(places.songIdAt(at(3241, 3241, 0))).toBe(4);
            expect(places.songIdAt(at(3241, 3241, 1))).toBe(2);
        });

        it('plays the smaller of two areas where they overlap', () => {
            expect(places.songIdAt(at(3215, 3215))).toBe(4);
            expect(places.songIdAt(at(3219, 3219))).toBe(4);
            expect(places.songIdAt(at(3220, 3220))).toBe(3);
        });

        it("ends an area at its box's edge: w tiles east from x, h north from y", () => {
            expect(places.songIdAt(at(3229, 3229))).toBe(3);
            expect(places.songIdAt(at(3230, 3229))).toBe(1);
            expect(places.songIdAt(at(3229, 3230))).toBe(1);
        });

        it('has edges for every area box and every floor with a song of its own', () => {
            expect(places.edges()).toEqual(
                expect.arrayContaining([
                    { x: 3210, y: 3210, w: 20, h: 20 },
                    { x: 3240, y: 3240, w: 4, h: 4, level: 0 },
                    { x: 3200, y: 3200, w: 64, h: 64, level: 1 },
                ]),
            );
        });
    });

    describe('polygons', () => {
        it('hold the tiles whose centres lie inside, as boxes', () => {
            expect(
                polygonBoxes([
                    [10, 10],
                    [10, 14],
                    [13, 14],
                    [13, 10],
                ]),
            ).toEqual([{ x: 10, y: 10, w: 3, h: 4 }]);
        });

        it('cover an L shape exactly, and keep a floor', () => {
            const boxes = polygonBoxes(
                [
                    [0, 0],
                    [0, 4],
                    [2, 4],
                    [2, 2],
                    [5, 2],
                    [5, 0],
                ],
                2,
            );
            const tiles = new Set(
                boxes.flatMap(box =>
                    Array.from({ length: box.w * box.h }, (_, i) => `${box.x + (i % box.w)},${box.y + Math.floor(i / box.w)}`),
                ),
            );
            expect(tiles.size).toBe(2 * 4 + 3 * 2);
            expect(tiles.has('4,1')).toBe(true);
            expect(tiles.has('4,2')).toBe(false);
            expect(tiles.has('1,3')).toBe(true);
            expect(boxes.every(box => box.level === 2)).toBe(true);
        });

        it('find a polygon area on its tiles only', () => {
            const { places } = loadMusicPlaces(
                MusicPlacesFileSchema.parse({
                    areas: [
                        {
                            name: 'triangle',
                            song: 'rs:small_area',
                            polygon: [
                                [3200, 3200],
                                [3210, 3200],
                                [3200, 3210],
                            ],
                        },
                    ],
                }),
                [],
                findSong,
                regions,
            );
            expect(places.songIdAt(at(3201, 3201))).toBe(4);
            expect(places.songIdAt(at(3208, 3208))).toBe(1);
        });
    });

    describe("mods' places", () => {
        it("let a mod set its own song over a game area of the same size, the mod's being declared later", () => {
            const box = { x: 3215, y: 3215, w: 5, h: 5 };
            const { places, problems } = loadMusicPlaces(
                MusicPlacesFileSchema.parse({ areas: [{ name: 'game', song: 'rs:same_size', box }] }),
                [source('promises', { areas: [{ name: 'a mod place', song: 'promises:theme', box }] })],
                findSong,
                regions,
            );
            expect(problems).toEqual([]);
            expect(places.songIdAt(at(3216, 3216))).toBe(700);
        });

        it('refuse a song a mod cannot see, one that is not there, a jingle, a floor set twice and a bad file', () => {
            const { places, problems } = loadMusicPlaces(
                MusicPlacesFileSchema.parse({ planes: [{ name: 'upstairs', song: 'rs:floor_song', region: 12850, level: 1 }] }),
                [
                    source('rival', {
                        planes: [{ name: 'their upstairs', song: 'rs:big_area', region: 12850, level: 1 }],
                        areas: [
                            { name: 'borrowed', song: 'other:theme', box: { x: 0, y: 0, w: 1, h: 1 } },
                            { name: 'missing', song: 'rival:nothing', box: { x: 0, y: 0, w: 1, h: 1 } },
                            { name: 'jingle', song: 'rs:jingle_9', box: { x: 0, y: 0, w: 1, h: 1 } },
                        ],
                    }),
                    source('broken', {
                        areas: [
                            {
                                name: 'both',
                                song: 'rs:big_area',
                                box: { x: 0, y: 0, w: 1, h: 1 },
                                polygon: [
                                    [0, 0],
                                    [1, 0],
                                    [0, 1],
                                ],
                            },
                        ],
                    }),
                ],
                findSong,
                regions,
            );
            expect(problems).toEqual([
                "rival's their upstairs and the game's upstairs both set region 12850, floor 1",
                'rival names other:theme in its music place borrowed, but does not depend on other (add it to depends_on)',
                "rival's music place missing names rival:nothing, which is no song",
                "rival's music place jingle names rs:jingle_9, which is no song",
                "broken's music places (places.json): areas.0: an area has a box or a polygon, not both",
            ]);
            expect(places.songIdAt(at(3200, 3200, 1))).toBe(2);
        });
    });

    it("names only the game's own songs in the game's places", () => {
        const regionsFile = JSON.parse(readFileSync('data/config/music/musicRegions.json', 'utf8')) as {
            musicRegions: { songId: number; songName: string }[];
        };
        const registry = new SongRegistry(regionsFile.musicRegions, [], 'data/music', 'cache');
        const { places, problems } = loadMusicPlaces(
            MusicPlacesFileSchema.parse(JSON.parse(readFileSync('data/config/music/musicAreas.json', 'utf8'))),
            [],
            key => registry.find(key),
            new Map(),
        );
        expect(problems).toEqual([]);
        expect(places.areas.length).toBeGreaterThan(0);

        // The Warriors' Guild: as recorded at its doors on the ground (OSRS 3276 t1745, 3146 t155), and in every tile of its upper rooms
        const guild = registry.find('rs:warriors_guild')?.id;
        const heard = [at(2876, 3546), at(2828, 3543), at(2868, 3536, 1), at(2875, 3536, 1), at(2843, 3536, 2)];
        expect(heard.map(tile => places.songIdAt(tile))).toEqual(heard.map(() => guild));
        expect([at(2877, 3546), at(2827, 3543), at(2868, 3536)].map(tile => places.songIdAt(tile))).toEqual([null, null, null]);
    });
});
