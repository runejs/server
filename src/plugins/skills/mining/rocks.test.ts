import { gameId } from '@engine/config/item-keys';
import { PICKAXES } from './pickaxes';
import { CREST_MINE, ROCKS, ROCKS1, ROCKS2, type Rock, emptyRockIds, inCrestMine, respawnTicks, rockFor, rockIds } from './rocks';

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

    it('empties blurite and the gem rock to rocks2', () => {
        expect(rockFor(2110)?.objects.get(2110)).toBe(ROCKS2);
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

describe('respawn time (Lost City scale_by_playercount)', () => {
    it('is the base on an empty world', () => {
        expect(respawnTicks(2400, 0)).toBe(2400);
    });

    it('rounds down as players come', () => {
        expect(respawnTicks(10, 1)).toBe(9);
        expect(respawnTicks(100, 1000)).toBe(75);
    });

    it('halves at 2000 players and goes no lower', () => {
        expect(respawnTicks(800, 2000)).toBe(400);
        expect(respawnTicks(800, 5000)).toBe(400);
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
