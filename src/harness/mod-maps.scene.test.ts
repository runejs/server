import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import { decodeLocs } from '@engine/cache/locs-codec';
import { Position } from '@engine/world/position';
import type { PlayerChannel, WorldMap } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A mod's map square walked (docs/MODS.md#map-squares). The mod is made here: Varrock's middle square, 50_53, copied to
 * 30_30, which the 435 cache does not have, decrypted as the importer will leave a square. The server builds it into
 * archive 5 and reads it from there, the client fetches it by name with zero keys, and the copy is the castle again:
 * the client's collision map around the player is the original's, tile for tile, and the player walks it. The mod also
 * overrides 50_53 itself with the same decrypted files, so the original is read through a replaced square as well.
 */
describe("a mod's map square", () => {
    const SEED = 65;
    /** Varrock's middle square: one the 435 cache encrypts, so replacing it has a key to drop. */
    const ORIGINAL = { x: 50, y: 53 };
    const COPY = { x: 30, y: 30 };
    /** How far around the player the client's map is read. */
    const RADIUS = 10;
    /** A street, on the square. */
    const SPOT = { x: 22, y: 18 };
    const at = (square: { x: number; y: number }, dx = 0, dy = 0) => ({ x: square.x * 64 + SPOT.x + dx, y: square.y * 64 + SPOT.y + dy });

    let work: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let originalLocs: number;

    beforeAll(async () => {
        work = mkdtempSync(join(tmpdir(), 'runejs-mod-maps-'));
        const filestore = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        // The library keeps its region index private; it is the way to a square's decrypted bytes
        const regions = filestore.regionStore as unknown as {
            regionIndex: { getFile(name: string, keys?: number[]): { content: Uint8Array } | null };
        };
        const square = `${ORIGINAL.x}_${ORIGINAL.y}`;
        const terrain = Buffer.from(regions.regionIndex.getFile(`m${square}`)!.content);
        const locs = Buffer.from(
            regions.regionIndex.getFile(`l${square}`, filestore.regionStore.getMapKeys(ORIGINAL.x, ORIGINAL.y))!.content,
        );
        originalLocs = decodeLocs(locs).length;

        const mod = join(work, 'mods', 'harness_maps');
        mkdirSync(join(mod, 'cache', 'maps'), { recursive: true });
        writeFileSync(
            join(mod, 'mod.json'),
            JSON.stringify({
                namespace: 'harness_maps',
                description: "Varrock's square again, where the 435 has none",
                version: '1.0.0',
                overrides: [`map:m${ORIGINAL.x}_${ORIGINAL.y}`],
                includes: { configs: false, hooks: false, cache: true },
            }),
        );
        writeFileSync(join(mod, 'cache', 'maps', `m${COPY.x}_${COPY.y}.dat`), terrain);
        writeFileSync(join(mod, 'cache', 'maps', `l${COPY.x}_${COPY.y}.dat`), locs);
        // And Varrock's own square, replaced by itself unencrypted: its key must go, or client and server misread it
        writeFileSync(join(mod, 'cache', 'maps', `m${square}.dat`), terrain);
        writeFileSync(join(mod, 'cache', 'maps', `l${square}.dat`), locs);

        scene = await Scene.create({ seed: SEED, builtCacheDir: join(work, 'build'), modsDir: join(work, 'mods') });
        scene.placePlayer({ at: at(ORIGINAL) });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    /** The client's collision map around the player, without the coordinates that tell the two squares apart. */
    const layout = (map: WorldMap): string[] => map.lines.map(line => line.replace(/^\s*\d+\s?/, ''));
    /**
     * The tiles where two layouts differ, as `x,y` from the window's corner, leaving out a tile where either shows an
     * NPC (N): Varrock's own stand in the original, hiding the tile under them, and nobody spawns in the copy.
     */
    const differences = (a: string[], b: string[]): string[] =>
        a.flatMap((line, row) =>
            [...line].flatMap((glyph, column) =>
                glyph === b[row]?.[column] || glyph === 'N' || b[row]?.[column] === 'N' ? [] : [`${column},${row}`],
            ),
        );

    let original: string[];

    it('is loaded by the world only when someone comes near, as any square', () => {
        const region = scene.world.chunkManager.regionMap.get(`${COPY.x},${COPY.y}`);
        // The world loads a region when someone comes near; the copy is loaded on the teleport below
        expect(region).toBeUndefined();
        expect(originalLocs).toBeGreaterThan(100);
    });

    it("is the original's layout, tile for tile, as the client draws it", async () => {
        expect(scene.world.chunkManager.regionMap.get(`${ORIGINAL.x},${ORIGINAL.y}`)!.objects.length).toBe(originalLocs);
        original = layout(await player.map(RADIUS));
        scene.world.findPlayer(scene.username)!.teleport(new Position(at(COPY).x, at(COPY).y, 0));
        await time.advance(4);
        const copy = await player.map(RADIUS);
        expect(copy.self).toEqual(at(COPY));
        expect(layout(copy).map(line => line.length)).toEqual(original.map(line => line.length));
        expect(differences(layout(copy), original)).toEqual([]);
        // And it is a real comparison: most of the window is walls and objects, not open ground
        expect(original.join('').replace(/[.~N@]/g, '').length).toBeGreaterThan(100);
        const region = scene.world.chunkManager.regionMap.get(`${COPY.x},${COPY.y}`)!;
        expect(region.objects.length).toBe(originalLocs);
    });

    it('is walked: the client routes over it and the server moves the player there', async () => {
        // The farthest open tile the client's own map of the copy says the player can reach
        const map = await player.map(RADIUS);
        const open = layout(map).flatMap((line, row) =>
            [...line].flatMap((glyph, column) =>
                glyph === '.' ? [{ x: map.self.x - RADIUS + column, y: map.self.y + RADIUS - row }] : [],
            ),
        );
        const distance = (tile: { x: number; y: number }) => Math.abs(tile.x - map.self.x) + Math.abs(tile.y - map.self.y);
        const target = open.sort((a, b) => distance(b) - distance(a))[0];
        expect(distance(target)).toBeGreaterThanOrEqual(6);
        const walk = await player.walkTo(target.x, target.y);
        expect(walk).toMatchObject({ targetReachable: true, sent: true, exact: true });
        for (let tick = 0; tick < 40; tick++) {
            await time.advance(1);
            const position = scene.world.findPlayer(scene.username)!.position;
            if (position.x === target.x && position.y === target.y) {
                break;
            }
        }
        const position = scene.world.findPlayer(scene.username)!.position;
        expect({ x: position.x, y: position.y }).toEqual(target);
    });
});
