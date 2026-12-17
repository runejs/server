import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { decodeSequenceFile } from '@engine/cache/sequence-codec';
import { kindRegistries } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { PNG } from 'pngjs';
import { Js5Store } from '@engine/cache/js5';
import { decodeSpotAnimFile } from '@engine/cache/spotanim-codec';
import { describeWithLockedMod, lockedMod } from './locked-mods';
import type { Lockstep } from './time';

/**
 * The God Wars import (docs/MODS.md#the-importer) in the game: the gwd mod as the importer wrote it, from OSRS build 26,
 * at the commit mods.lock.json pins (its own repository's; fetched to .cache/mods, or skipped saying why when it can
 * be neither fetched nor found there). Its sequences include frame sounds, so it needs group 12 in the newer format and
 * the client that reads it: these run with RUNEJS_SEQUENCE_CLIENT_DIR naming one, and are skipped otherwise.
 */
const sequenceClient = process.env.RUNEJS_SEQUENCE_CLIENT_DIR;
const gwd = sequenceClient ? lockedMod('gwd') : { why: 'no RUNEJS_SEQUENCE_CLIENT_DIR' };
const describeWithGwd = sequenceClient ? describeWithLockedMod('gwd', gwd) : describe.skip;
const gwdDir = 'dir' in gwd ? gwd.dir : '';

describeWithGwd('the God Wars import', () => {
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
        cpSync(gwdDir, join(work, 'mods', 'gwd'), { recursive: true, filter: source => !source.endsWith('/.git') });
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
        const dir = join(gwdDir, 'cache', 'sequences');
        const files = readdirSync(dir).sort();
        expect(files.length).toBe(Object.keys(JSON.parse(readFileSync(join(gwdDir, 'imported.json'), 'utf8')).imported.sequences).length);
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
            npc.despawn();
        }
        await time.advance(1);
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

    it('builds every graphic it imported with its model and sequence, and the client draws the ones a tile shows', async () => {
        const spots = Object.keys(JSON.parse(readFileSync(join(gwdDir, 'imported.json'), 'utf8')).imported.spotanims);
        expect(spots.length).toBeGreaterThan(0);
        // In the cache the client was served: each spot anim, its model in archive 7 and its sequence in group 12
        const built = Js5Store.open(join(work, 'build'));
        const group13 = built.groupFiles(2, 13);
        const sequences = built.groupFiles(2, 12);
        const models = built.referenceTable(7).groups;
        const unbuilt = spots.filter(key => {
            const spot = decodeSpotAnimFile(0, group13.get(kindRegistries.spotanims.idOf(key)!)!);
            return !models.has(spot.model!) || !sequences.has(spot.sequence!);
        });
        expect(unbuilt).toEqual([]);

        // Drawn on a tile: the launch and cast graphics (projectiles draw in flight, and Graardor's dust, pale on any
        // floor, shows on him as he smashes: they are seen in the fight, gwd-slice)
        const me = scene.world.findPlayer(scene.username)!;
        me.teleport(new Position(AT.x, AT.y, AT.level));
        await time.advance(3);
        // Four tiles south: drawn low in the game view, clear of the player and their idle sway
        const tile = new Position(me.position.x - 1, me.position.y - 4, me.position.level);
        const raised = new Position(me.position.x + 1, me.position.y - 4, me.position.level);
        const inView = (png: PNG, at: number) => {
            const pixel = at / 4;
            const x = pixel % png.width;
            const y = Math.floor(pixel / png.width);
            return x >= 4 && x < 516 && y >= 200 && y < 338;
        };
        const frame = async (name: string) => PNG.sync.read(readFileSync(await player.screenshot(join(work, `${name}.png`))));
        const drawnBy: Record<string, number> = {};
        const onTile = ['gwd:sergeant_steelwill_launch', 'gwd:sergeant_grimspike_launch'];
        // The same measure with nothing sent: it must stay under the bar, or the bar proves nothing
        for (const key of ['nothing', ...onTile]) {
            const plain: PNG[] = [];
            for (const name of ['plain_0', 'plain_1', 'plain_2']) {
                await time.advance(1);
                plain.push(await frame(name));
            }
            const last = plain[plain.length - 1];
            const moving = (at: number) => plain.some(other => [0, 1, 2].some(c => other.data[at + c] !== last.data[at + c]));
            if (key !== 'nothing') {
                me.outgoingPackets.sendStationaryGraphic(tile, kindRegistries.spotanims.idOf(key)!, 0, 0);
                me.outgoingPackets.sendStationaryGraphic(raised, kindRegistries.spotanims.idOf(key)!, 90, 0);
            }
            let drawn = 0;
            for (const name of ['shown_0', 'shown_1']) {
                await time.advance(1);
                const shown = await frame(name);
                let count = 0;
                for (let at = 0; at < shown.data.length; at += 4) {
                    if (inView(shown, at) && [0, 1, 2].some(c => last.data[at + c] !== shown.data[at + c]) && !moving(at)) count++;
                }
                drawn = Math.max(drawn, count);
            }
            drawnBy[key] = drawn;
            await time.advance(4);
        }
        expect(drawnBy.nothing).toBeLessThan(20);
        expect(onTile.filter(key => drawnBy[key] < 100)).toEqual([]);
    });
});
