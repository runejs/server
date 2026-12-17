import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { decodeSequenceFile } from '@engine/cache/sequence-codec';
import { kindRegistries } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The God Wars import (MODS-PLAN.md M6) in the game: mods/gwd as the importer wrote it, from OSRS build 26. Its
 * sequences include frame sounds, so it needs group 12 in the newer format and the client that reads it: these run
 * with RUNEJS_SEQUENCE_CLIENT_DIR naming one, and are skipped otherwise.
 */
const sequenceClient = process.env.RUNEJS_SEQUENCE_CLIENT_DIR;
const describeWithSequences = sequenceClient ? describe : describe.skip;

describeWithSequences('the God Wars import', () => {
    /** In Graardor's stronghold, on level 2 as in OSRS. */
    const AT = { x: 2870, y: 5360, level: 2 };
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let work: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = sequenceClient;
        work = mkdtempSync(join(tmpdir(), 'runejs-gwd-'));
        // The boot registers gwd's keys: a copy of the data, so the committed registries are not written here
        cpSync('data', join(work, 'data'), { recursive: true });
        // The import as the importer wrote it: without the slice's combat config and spawns (gwd-slice fights them)
        cpSync('mods', join(work, 'mods'), { recursive: true });
        rmSync(join(work, 'mods', 'gwd', 'config', 'npcs', 'bandos.json'));
        rmSync(join(work, 'mods', 'gwd', 'config', 'npc-spawns'), { recursive: true });
        scene = await Scene.create({
            seed: 66,
            dataDir: join(work, 'data'),
            builtCacheDir: join(work, 'build'),
            modsDir: join(work, 'mods'),
            sequenceFormat: 'newer',
        });
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 300_000);

    afterAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = clientDir;
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    it("reads every one of the import's sequences as the source has them, frame sounds and all", async () => {
        const dir = join('mods', 'gwd', 'cache', 'sequences');
        const files = readdirSync(dir).sort();
        expect(files.length).toBe(
            Object.keys(JSON.parse(readFileSync(join('mods', 'gwd', 'imported.json'), 'utf8')).imported.sequences).length,
        );
        const differing: string[] = [];
        for (const file of files) {
            const slug = file.replace(/\.dat$/, '');
            const expected = decodeSequenceFile(0, readFileSync(join(dir, file)), 'newer').frames ?? [];
            const seen = await player.animation(kindRegistries.sequences.idOf(`gwd:${slug}`)!);
            if (!seen.exists || seen.frameCount !== expected.length || seen.frameLengths.join() !== expected.map(f => f.length).join()) {
                differing.push(slug);
            }
        }
        expect(differing).toEqual([]);
        // Graardor's frames and framemap clashed with the 435's and moved; his stand plays from where they went
        expect(kindRegistries.frames.idOf('gwd:general_graardor_stand')).not.toBe(1124);
        expect(kindRegistries.framemaps.idOf('gwd:general_graardor_stand')).not.toBe(1003);
    });

    it('draws General Graardor and his sergeants, each with its own options', async () => {
        const spawns: [string, number, number][] = [
            ['gwd:general_graardor', 0, 5],
            ['gwd:sergeant_strongstack', -3, 2],
            ['gwd:sergeant_steelwill', 3, 2],
            ['gwd:sergeant_grimspike', 0, -3],
        ];
        for (const [key, dx, dy] of spawns) {
            const npc = await scene.world.spawnNpc(key, new Position(AT.x + dx, AT.y + dy, AT.level), 'SOUTH', 0, null, { respawn: false });
            await time.advance(2);
            const menu = await player.menuFor(`npc:${npc.worldIndex}`);
            expect({ key, options: menu.options }).toEqual({ key, options: expect.arrayContaining(['Fight']) });
        }
    });

    it('is walked: the player crosses the stronghold to its farthest open tile', async () => {
        const RADIUS = 10;
        const map = await player.map(RADIUS);
        const open = map.lines.flatMap((line, row) =>
            [...line.replace(/^\s*\d+\s?/, '')].flatMap((glyph, column) =>
                glyph === '.' ? [{ x: map.self.x - RADIUS + column, y: map.self.y + RADIUS - row }] : [],
            ),
        );
        const distance = (tile: { x: number; y: number }) => Math.abs(tile.x - map.self.x) + Math.abs(tile.y - map.self.y);
        const target = open.sort((a, b) => distance(b) - distance(a))[0];
        expect(distance(target)).toBeGreaterThanOrEqual(8);
        expect(await player.walkTo(target.x, target.y)).toMatchObject({ targetReachable: true, exact: true });
        for (let tick = 0; tick < 30; tick++) {
            await time.advance(1);
            const { x, y } = scene.world.findPlayer(scene.username)!.position;
            if (x === target.x && y === target.y) break;
        }
        const { x, y } = scene.world.findPlayer(scene.username)!.position;
        expect({ x, y }).toEqual(target);
    });
});
