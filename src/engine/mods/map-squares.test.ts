import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { decodeLocs, encodeLocs } from '@engine/cache/locs-codec';
import { placeModSquares, readModSquares, squareClaimProblems } from './map-squares';

describe("a mod's map squares", () => {
    let dir: string;
    const locs = encodeLocs([
        { objectId: 1276, x: 3, y: 4, level: 0, type: 10, orientation: 0 },
        { objectId: 26461, x: 10, y: 10, level: 0, type: 0, orientation: 2 },
    ]);

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'mod-squares-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('are read in pairs, and anything else there is named', () => {
        writeFileSync(join(dir, 'm44_83.dat'), Buffer.from([0]));
        writeFileSync(join(dir, 'l44_83.dat'), locs);
        writeFileSync(join(dir, 'm45_83.dat'), Buffer.from([0]));
        writeFileSync(join(dir, 'keys.json'), '{}');
        writeFileSync(join(dir, '.DS_Store'), '');
        mkdirSync(join(dir, 'old'));
        const problems: string[] = [];
        const squares = readModSquares(dir, 'gwd', problems);
        expect([...squares.keys()]).toEqual(['44_83']);
        expect(problems).toEqual([
            "gwd's cache/maps/keys.json: a square's files are m<x>_<y>.dat and l<x>_<y>.dat, x and y 0 to 255",
            "gwd's cache/maps/old: a square's files are m<x>_<y>.dat and l<x>_<y>.dat, x and y 0 to 255",
            "gwd's cache/maps has m45_83.dat but not l45_83.dat: a square needs both",
        ]);
    });

    it('belong to one mod each, and replace a 435 square only by an override it lists', () => {
        const native = (square: string) => square === '50_50';
        expect(
            squareClaimProblems(
                [
                    { namespace: 'gwd', overrides: [], squares: ['44_83'] },
                    { namespace: 'castle', overrides: ['map:m50_50'], squares: ['50_50'] },
                ],
                native,
            ),
        ).toEqual([]);
        expect(
            squareClaimProblems(
                [
                    { namespace: 'gwd', overrides: ['map:m44_84'], squares: ['44_83', '50_50'] },
                    { namespace: 'rival', overrides: [], squares: ['44_83'] },
                ],
                native,
            ),
        ).toEqual([
            'gwd writes the map square 50_50, which the 435 cache has: list "map:m50_50" in its mod.json\'s overrides to replace it',
            'gwd overrides map:m44_84, but writes no such square (cache/maps/m44_84.dat and its l-file)',
            'rival and gwd both write the map square 44_83 (map:m44_83): they collide',
        ]);
    });

    it("place the mod's own objects under their registered numbers, and the 435's as they are", () => {
        const squares = new Map([['44_83', { map: Buffer.from([0]), locs }]]);
        const placed = placeModSquares('gwd', squares, { big_door: 26461 }, key => (key === 'gwd:big_door' ? 19122 : undefined));
        expect(decodeLocs(placed.get('44_83')!.locs).map(loc => loc.objectId)).toEqual([1276, 19122]);
        expect(placeModSquares('gwd', squares, undefined, () => undefined).get('44_83')!.locs).toBe(locs);
        expect(() => placeModSquares('gwd', squares, { gate: 85 }, () => undefined)).toThrow(
            /numbers the object gate, but gwd:gate is no object/,
        );
    });
});
