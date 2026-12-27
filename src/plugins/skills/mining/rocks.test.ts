import { gameId } from '@engine/config/item-keys';
import { respawnTicks } from '@engine/world/skill-util/respawn';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import { PICKAXES } from './pickaxes';
import { CREST_MINE, ROCKS, ROCKS1, ROCKS2, type Rock, emptyRockIds, inCrestMine, rockFor, rockIds } from './rocks';

const rock = (oreName: string): Rock => ROCKS.find(candidate => candidate.oreName === oreName)!;

describe('the rocks (Lost City 377 mine.dbrow)', () => {
    it.each([
        ['clay', 1, 5, [128, 400], 6],
        ['copper', 1, 17.5, [128, 400], 10],
        ['tin', 1, 17.5, [128, 400], 10],
        ['iron', 15, 35, [96, 350], 20],
        ['silver', 20, 40, [25, 200], 200],
        ['coal', 30, 50, [16, 100], 100],
        ['gold', 40, 65, [7, 75], 200],
        ['mithril', 55, 80, [5, 50], 400],
        ['adamantite', 70, 95, [2, 25], 800],
        ['runite', 85, 125, [1, 18], 2400],
        ['blurite', 10, 17.5, [95, 350], 80],
        ['gems', 40, 65, [28, 70], 200],
    ])('%s: level %d, %d experience, odds %j, respawn %d', (name, level, experience, odds, respawn) => {
        expect(rock(name)).toMatchObject({ level, experience, odds, respawn });
    });

    it('gives mithril 80 experience', () => {
        expect(rockFor(2102)?.experience).toBe(80);
    });

    it.each([
        [2108, 2109],
        [2090, 2091],
        [2094, 2095],
        [2092, 2093],
        [2096, 2097],
        [2098, 2099],
        [2100, 2101],
        [2102, 2103],
        [2104, 2105],
        [2106, 2107],
    ])('empties %d to rocks1 (450) and %d to rocks2 (452)', (first, second) => {
        expect(rockFor(first)?.objects.get(first)).toBe(ROCKS1);
        expect(rockFor(second)?.objects.get(second)).toBe(ROCKS2);
    });

    it("empties blurite to its own stone's empty rock, and the gem rock to rocks2", () => {
        expect(rockFor(2110)?.objects.get(2110)).toBe(10587);
        expect(rockFor(2111)?.objects.get(2111)).toBe(ROCKS2);
    });

    it('never empties the Rune Essence rock', () => {
        expect(rockFor(2491)?.objects.get(2491)).toBeNull();
    });

    it('keeps "Mine" and "Prospect" on all four of Lost City\'s empty rocks, and never makes them full ones', () => {
        expect(emptyRockIds()).toEqual(expect.arrayContaining([450, 451, 452, 453]));
        for (const id of [450, 451, 452, 453]) {
            expect(rockIds()).not.toContain(id);
        }
    });

    it('maps each rock id once', () => {
        expect(new Set(rockIds()).size).toBe(rockIds().length);
    });

    it('gives every ore an item that exists', () => {
        for (const candidate of ROCKS.filter(r => r.ore)) {
            expect(() => gameId(candidate.ore!)).not.toThrow();
        }
    });
});

describe('the quarry (OSRS)', () => {
    it.each([
        [
            'sandstone',
            35,
            [
                ['rs:sandstone_10kg', 60],
                ['rs:sandstone_5kg', 50],
                ['rs:sandstone_2kg', 40],
                ['rs:sandstone_1kg', 30],
            ],
        ],
        [
            'granite',
            45,
            [
                ['rs:granite:5kg', 75],
                ['rs:granite:2kg', 60],
                ['rs:granite', 50],
            ],
        ],
        ['limestone', 10, [['rs:limestone', 26.5]]],
    ])('%s: level %d, its pieces from the biggest', (name, level, pieces) => {
        const found = rock(name);
        expect(found.level).toBe(level);
        expect([found, ...(found.smaller ?? [])].map(piece => [piece.ore, piece.experience])).toEqual(pieces);
    });

    it('leaves limestone in three stages, none of them empty but the last', () => {
        expect([...rock('limestone').objects]).toEqual([
            [4027, 4028],
            [4028, 4029],
            [4029, 4030],
        ]);
        expect(emptyRockIds()).toEqual(expect.arrayContaining([4030, 10944, 10945]));
        expect(rockIds().filter(id => emptyRockIds().includes(id))).toEqual([]);
    });
});

describe('respawn time (Lost City scale_by_playercount)', () => {
    it('is a tick under the base on an empty world, and with a player on it', () => {
        expect(respawnTicks(2400, 0)).toBe(2399);
        expect(respawnTicks(10, 1)).toBe(9);
    });

    it('shortens as players come', () => {
        expect(respawnTicks(10, 400)).toBe(8);
        expect(respawnTicks(100, 1000)).toBe(74);
    });

    it('halves at 2000 players and goes no lower', () => {
        expect(respawnTicks(800, 2000)).toBe(399);
        expect(respawnTicks(800, 5000)).toBe(399);
    });
});

describe('the Family Crest mine', () => {
    it('takes in its corners and nothing outside', () => {
        expect(inCrestMine({ x: CREST_MINE.minX, y: CREST_MINE.minY, level: 0 })).toBe(true);
        expect(inCrestMine({ x: CREST_MINE.maxX, y: CREST_MINE.maxY, level: 0 })).toBe(true);
        expect(inCrestMine({ x: CREST_MINE.maxX + 1, y: CREST_MINE.maxY, level: 0 })).toBe(false);
        expect(inCrestMine({ x: CREST_MINE.minX, y: CREST_MINE.minY, level: 1 })).toBe(false);
    });
});

describe('the pickaxes', () => {
    it('roll every 8 ticks for bronze down to every 3 for rune', () => {
        expect([...PICKAXES].reverse().map(pickaxe => [pickaxe.level, pickaxe.ticksPerRoll])).toEqual([
            [1, 8],
            [1, 7],
            [6, 6],
            [21, 5],
            [31, 4],
            [41, 3],
        ]);
    });

    it("swing Jagex's human_mining_<metal>_pickaxe animations", () => {
        expect([...PICKAXES].reverse().map(pickaxe => pickaxe.animation)).toEqual([625, 626, 627, 629, 628, 624]);
    });
});

/** The vein colours of the cache's rocks, by the ore they show (recolour 24 of the rock models). */
const VEINS: Record<number, string> = {
    0: 'coal',
    53: 'tin',
    57: 'tin',
    74: 'silver',
    2576: 'iron',
    3776: 'copper',
    4645: 'copper',
    6589: 'clay',
    6705: 'clay',
    7366: 'silver',
    8128: 'gold',
    8885: 'gold',
    10508: 'coal',
    21662: 'adamantite',
    34099: 'runite',
    39869: 'blurite',
    43297: 'mithril',
    55201: 'gems',
};
const VEIN = 24;
/** The stone's own colour in the rock models that have one to recolour. */
const STONES = [10299, 37];
/** The three shapes, each modelled with a vein and, in some stones, without. */
const SHAPES: Record<number, number> = { 3184: 0, 9528: 0, 3183: 1, 9526: 1, 3195: 2, 9527: 2, 4906: 0, 4907: 1, 4908: 2 };
/** The veins in the Abandoned Mine's walls: the colour their models have the ore in, and the one the empty three have there. */
const WALL_VEIN = 22464;
const BARE_WALL = 7851;

/** Objects with a "Mine" option that stand on the map and are not mined for ore here, and why. */
const NOT_ORE: Record<string, number[]> = {
    "Lunar Isle's stalagmites and rock, for lunar ore: no source for them yet": [16679, 16680, 16684],
    'Feldip Hills: plain rock for the Recipe for Disaster': [12564],
    "Miscellania's coal, dug by the kingdom's workers": [4676],
    "Castle Wars' collapsed tunnels": [4437],
    'Tutorial Island': [3042, 3043],
    "Heroes' Quest": [2634],
    'The Tourist Trap': [2704],
    Watchtower: [2816],
    'Tears of Guthix': [6669, 6670, 6671],
    'Between a Rock...': [5989, 5990, 5991],
    'Darkness of Hallowvale': [17962],
};

describe("the cache's rocks", () => {
    const { objectStore } = new Filestore('cache', { xteas: {} }).configStore;
    const mineable = new Map<number, { vein?: number; stone?: number; shape?: number }>();
    for (let id = 0; id < 19200; id++) {
        try {
            const object = objectStore.getObject(id);
            if (!object?.options?.some(option => option?.toLowerCase() === 'mine')) {
                continue;
            }
            const { recolorToFind, recolorToReplace, objectModels } = object.rendering ?? {};
            const colour = (from: number) => recolorToReplace?.[recolorToFind?.indexOf(from) ?? -1];
            mineable.set(id, {
                vein: colour(VEIN) ?? colour(WALL_VEIN),
                stone: STONES.map(colour).find(found => found !== undefined) ?? (colour(WALL_VEIN) && BARE_WALL),
                shape: objectModels?.length === 1 ? SHAPES[objectModels[0]] : undefined,
            });
        } catch {
            // No object by that id
        }
    }

    it('give the ore their vein shows, and empty to the same stone and shape without a vein', () => {
        const wrong: string[] = [];
        for (const [id, { vein, stone, shape }] of mineable) {
            const oreName = vein === undefined || vein === stone ? undefined : VEINS[vein];
            if (!oreName || stone === undefined || shape === undefined) {
                continue;
            }
            const found = rockFor(id);
            const empty = mineable.get(found?.objects.get(id) ?? -1);
            const emptied = empty?.stone === stone && empty.shape === shape && (empty.vein === undefined || empty.vein === stone);
            if (found?.oreName !== oreName || !emptied) {
                wrong.push(`${id} shows ${oreName}, is ${found?.oreName}, empties to ${found?.objects.get(id)}`);
            }
        }
        expect(wrong).toEqual([]);
    });

    it('are all mined, or known to be empty or not ore, wherever one stands on the map', async () => {
        const { regionStore } = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        const standing = new Map<number, string>();
        let squares = 0;
        for (let x = 0; x < 256; x++) {
            for (let y = 0; y < 256; y++) {
                try {
                    const objects = regionStore.getLandscapeFile(x, y)?.landscapeObjects ?? [];
                    squares += objects.length ? 1 : 0;
                    for (const object of objects) {
                        standing.set(object.objectId, `${object.objectId} at ${object.x},${object.y},${object.level}`);
                    }
                } catch {
                    // Not a square, or one we have no key for
                }
            }
        }
        expect(squares).toBeGreaterThan(600);
        const known = new Set([...rockIds(), ...emptyRockIds(), ...Object.values(NOT_ORE).flat()]);
        expect([...mineable.keys()].filter(id => standing.has(id) && !known.has(id)).map(id => standing.get(id))).toEqual([]);
        expect([...Object.values(NOT_ORE).flat()].filter(id => !standing.has(id) || rockFor(id))).toEqual([]);
    }, 120_000);
});
