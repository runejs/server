import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { gameId } from '@engine/config/item-keys';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import * as fishing from '../../../../data/config/fishing.json';
import { landed } from './big-fish';

const { fish, methods, moves, spots, fixedSpots, burnsInLava, tools } = fishing;

describe('the big fish', () => {
    afterEach(unseedRandom);

    const bass = methods.big_net.haul.find(({ item }) => item === 'rs:raw_bass')!;
    const kinds: [string, { item: string; message?: string; big?: { item: string; oneIn: number; message: string } }, number][] = [
        ['bass', bass, 1000],
        ['swordfish', { item: 'rs:raw_swordfish', ...fish['rs:raw_swordfish'] }, 2500],
        ['shark', { item: 'rs:raw_shark', ...fish['rs:raw_shark'] }, 5000],
    ];

    it.each(kinds)('brings up a big %s now and then, and else the usual one', (name, row, oneIn) => {
        seedRandom(2006);
        const catches = Array.from({ length: oneIn * 20 }, () => landed(row));
        const big = catches.filter(({ item }) => item === `rs:big_${name}`);
        expect(row.big?.oneIn).toBe(oneIn);
        expect(big.length).toBeGreaterThan(8);
        expect(big.length).toBeLessThan(35);
        expect(big[0].message).toBe(`You catch an enormous ${name}!`);
        expect(catches.filter(({ item }) => item === row.item)).toHaveLength(catches.length - big.length);
    });

    it('is not for the other fish', () => {
        expect(landed({ item: 'rs:raw_pike', ...fish['rs:raw_pike'] })).toMatchObject({ item: 'rs:raw_pike' });
    });
});

describe('the fishing data', () => {
    it('casts a second time only for pike', () => {
        const recasting = Object.entries(methods).filter(([, method]) => 'recastOneIn' in method);
        expect(recasting.map(([name]) => name)).toEqual(['river_bait']);
    });

    it('has the big fish of the 435 cache', () => {
        expect(['rs:big_bass', 'rs:big_swordfish', 'rs:big_shark'].map(gameId)).toEqual([7989, 7991, 7993]);
    });

    it('knows every way of fishing its spots name', () => {
        const waters = [...spots, ...fixedSpots];
        const ways = waters.flatMap(({ options }) => Object.values(options as Record<string, string>));
        expect(ways.filter(way => !(way in methods))).toEqual([]);
    });

    it("has nothing for a fly rod at the salt water's net and bait (Lost City's saltfish.rs2)", () => {
        const salt = spots.filter(({ kind }) => kind === 'salt');
        expect(salt).toHaveLength(10);
        expect(salt.every(({ items }) => (items as Record<string, unknown>)['rs:fly_fishing_rod'] === null)).toBe(true);
    });

    it('has no spot that walks: each stands still, and comes up elsewhere', () => {
        const folder = join('data', 'config', 'npc-spawns');
        const spawns = readdirSync(folder, { recursive: true, encoding: 'utf-8' })
            .filter(file => file.endsWith('.json'))
            .flatMap(
                file =>
                    JSON.parse(readFileSync(join(folder, file), 'utf8')) as {
                        npc: string;
                        spawn_x: number;
                        spawn_y: number;
                        movement_radius?: number;
                    }[],
            );
        const water = spawns.filter(({ npc }) => /^rs:fishing_spot(:|$)/.test(npc));
        expect(water.length).toBeGreaterThan(150);
        expect(water.filter(({ movement_radius }) => movement_radius).map(({ npc }) => npc)).toEqual([]);

        // It comes up in its own water: every spawn is within five tiles of one of its list
        const lists = moves as Record<string, number[][]>;
        const stray = water.filter(({ npc, spawn_x, spawn_y }) => {
            const list = lists[spots.find(spot => spot.npc === npc)?.moves ?? ''];
            return list && !list.some(([x, y]) => Math.max(Math.abs(x - spawn_x), Math.abs(y - spawn_y)) <= 5);
        });
        expect(stray).toEqual([]);
    });

    it('moves no spot to where there is water on every side of it', async () => {
        const store = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        const isFloor = (x: number, y: number): boolean => {
            const { tileSettings } = store.regionStore.getMapFile(x >> 6, y >> 6)!;
            const setting = (level: number): number => tileSettings[level][x & 63][y & 63];
            const level = setting(1) & 2 ? 1 : 0;
            return (setting(level) & 1) === 0;
        };
        const dry = Object.entries(moves as Record<string, number[][]>).flatMap(([water, tiles]) =>
            tiles
                .filter(([x, y]) => !(isFloor(x + 1, y) || isFloor(x - 1, y) || isFloor(x, y + 1) || isFloor(x, y - 1)))
                .map(([x, y]) => `${water} ${x},${y}`),
        );
        expect(dry).toEqual([]);
    });

    it("has a water for every spot to move about, but for the karambwans' own, which stay", () => {
        // 1175 is a karambwanji spot nothing spawns, in no recording either
        expect(spots.filter(spot => !(spot.moves in moves)).map(({ npc }) => npc.split(':').pop())).toEqual([
            '1175',
            '1176',
            '1177',
            '1178',
        ]);
    });

    it('burns every tool over lava but the oily rod', () => {
        const lava = [...spots, ...fixedSpots].filter(water => 'burns' in water);
        expect(lava).toHaveLength(2);
        expect(lava.every(({ items }) => Object.keys(items).join() === 'rs:oily_fishing_rod')).toBe(true);
        const safe = Object.keys(tools).filter(tool => !(tool in burnsInLava));
        expect(safe.sort()).toEqual(['rs:karambwan_vessel:3159', 'rs:lobster_pot', 'rs:oily_fishing_rod']);
        expect(Object.keys(burnsInLava).every(key => gameId(key) > 0)).toBe(true);
    });
});
