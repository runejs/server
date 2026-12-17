import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { combatZoneKey, modMultiwayZones } from './combat-areas';

describe("a mod's multi-way areas", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'runejs-combat-areas-'));
        mkdirSync(join(dir, 'combat-areas'));
    });

    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const load = (areas: unknown[]) => {
        writeFileSync(join(dir, 'combat-areas', 'areas.json'), JSON.stringify({ multiway: areas }));
        const problems: string[] = [];
        const zones = modMultiwayZones([{ namespace: 'test', dir: join(dir, 'combat-areas') }], problems);
        return { zones, problems };
    };

    it('covers every zone of its rectangle, on its level', () => {
        const { zones, problems } = load([{ name: 'a room', x: 2816, y: 5248, width: 16, height: 8, level: 2 }]);
        expect(problems).toEqual([]);
        expect([...zones].sort()).toEqual([combatZoneKey(2, 2816, 5248), combatZoneKey(2, 2824, 5248)].sort());
        expect(zones.has(combatZoneKey(2, 2831, 5255))).toBe(true);
        expect(zones.has(combatZoneKey(2, 2832, 5248))).toBe(false);
        expect(zones.has(combatZoneKey(1, 2816, 5248))).toBe(false);
    });

    it('covers every level when it names none', () => {
        const { zones } = load([{ name: 'a dungeon', x: 2816, y: 5248, width: 8, height: 8 }]);
        expect(zones.size).toBe(4);
    });

    it('refuses an area that is not whole zones', () => {
        const { zones, problems } = load([{ name: 'a corner', x: 2817, y: 5248, width: 8, height: 8 }]);
        expect(zones.size).toBe(0);
        expect(problems).toEqual([expect.stringContaining('a corner is not whole zones of 8 tiles')]);
    });
});
