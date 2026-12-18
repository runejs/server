import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { NEWER_SEQUENCE_GROUP } from '@engine/cache/build-cache';
import { Js5Store } from '@engine/cache/js5';
import { decodeNpcFile } from '@engine/cache/npc-codec';
import { SequenceDefinition, decodeSequenceFile, encodeSequenceFile } from '@engine/cache/sequence-codec';
import { kindRegistries } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { PNG } from 'pngjs';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A server with its sequences in the newer format (docs/MODS.md#sequences-and-the-client) and the harness's client,
 * which reads group 64: the client is not turned away, reads every one of the 435's 5108 sequences from group 64,
 * re-encoded, as the 435 cache has them, while group 12 stays the 435's byte for byte; and it draws a mod's rat, posed
 * by a sequence with frame sounds (which the 435 format cannot hold), exactly as the 435 rat in the same pose.
 */
describe('sequences in the newer format', () => {
    const SEED = 64;
    const AT = { x: 3222, y: 3218 };
    const RAT_AT = { x: 3222, y: 3216 };
    const RAT = 47;
    const POSE = 32;
    const CROP = 64;

    const source = Js5Store.open('cache');
    const nativeSequences = source.groupFiles(2, 12);
    const rat = decodeNpcFile(RAT, source.groupFiles(2, 9).get(RAT)!);
    const stand = decodeSequenceFile(rat.standAnimation!, nativeSequences.get(rat.standAnimation!)!, '435');
    const pose = stand.frames![POSE];
    const frameGroup = Math.floor(pose.frame / 65536);
    const model = rat.models![0];

    let work: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const write = (path: string, contents: string | Buffer) => {
        mkdirSync(join(path, '..'), { recursive: true });
        writeFileSync(path, contents);
    };
    /** The pose as a sequence, with frame sounds after it, as OSRS's sequences carry them. */
    const poseSequence = () =>
        encodeSequenceFile(
            Object.assign(new SequenceDefinition(), { gameId: 0, frames: [{ length: 5, frame: pose.frame }], frameSounds: [0x0a0b0c] }),
            'newer',
        );
    const posed = (cache: object) => ({ cache: { name: 'Rat', size: 1, options: [null, 'Attack', null, null, null], ...cache } });

    beforeAll(async () => {
        work = mkdtempSync(join(tmpdir(), 'runejs-sequence-format-'));
        const dataDir = join(work, 'data');
        const modsDir = join(work, 'mods');
        mkdirSync(join(work, 'shots'));
        // The build moves the sequences' group version: a copy of the data, so the committed registry is never written
        cpSync('data', dataDir, { recursive: true });

        const anim = join(modsDir, 'harness_anim');
        const manifest = (namespace: string) =>
            JSON.stringify({
                namespace,
                description: 'A rat for the sequence-format scene',
                version: '1.0.0',
                includes: { configs: true, hooks: false, cache: true },
                // Mods' sequences go only into group 64
                requires: { sequence_format: 'newer' },
            });
        write(join(anim, 'mod.json'), manifest('harness_anim'));
        write(join(anim, 'cache', 'models', 'rat.dat'), source.groupFiles(7, model).get(0)!);
        const frames = source.groupFiles(0, frameGroup);
        const framemap = frames.get(pose.frame % 65536)!.readUInt16BE(0);
        write(join(anim, 'cache', 'framemaps', 'rat.dat'), source.groupFiles(1, framemap).get(0)!);
        for (const [file, bytes] of frames) {
            write(join(anim, 'cache', 'frames', 'rat', `${file}.dat`), bytes);
        }
        write(join(anim, 'cache', 'sequences', 'rat_pose.dat'), poseSequence());
        write(
            join(anim, 'cache', 'numbers.json'),
            JSON.stringify({ models: { rat: model }, framemaps: { rat: framemap }, frames: { rat: frameGroup } }),
        );
        write(
            join(anim, 'config', 'npcs', 'rat.json'),
            JSON.stringify({ 'harness_anim:rat': posed({ models: ['harness_anim:rat'], animations: { stand: 'harness_anim:rat_pose' } }) }),
        );
        const twin = join(modsDir, 'harness_twin');
        write(join(twin, 'mod.json'), manifest('harness_twin'));
        write(join(twin, 'cache', 'sequences', 'rat_pose.dat'), poseSequence());
        write(
            join(twin, 'config', 'npcs', 'rat.json'),
            JSON.stringify({ 'harness_twin:rat': posed({ models: [model], animations: { stand: 'harness_twin:rat_pose' } }) }),
        );

        scene = await Scene.create({ seed: SEED, dataDir, builtCacheDir: join(work, 'build'), modsDir, sequenceFormat: 'newer' });
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        // Only the rats drawn here: Lumbridge's own NPCs wander, and one passing through a crop would differ
        scene.removeNpcsInView(RAT_AT);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    it('keeps the client that reads them: it is not turned away', async () => {
        await time.advance(15);
        expect(scene.world.findPlayer(scene.username)).not.toBeNull();
        expect((await player.look()).chat.map(line => line.text).join(' ')).not.toMatch(/cannot read this server's animations/);
    });

    it("reads every one of the 435's sequences from group 64, re-encoded, as the 435 cache has them", async () => {
        const differing: number[] = [];
        for (const [id, file] of nativeSequences) {
            const expected = decodeSequenceFile(id, file, '435').frames ?? [];
            const seen = await player.animation(id);
            const lengths = expected.map(({ length }) => length);
            if (!seen.exists || seen.frameCount !== expected.length || seen.frameLengths.join() !== lengths.join()) {
                differing.push(id);
            }
        }
        expect(nativeSequences.size).toBe(5108);
        expect(differing).toEqual([]);
        // Group 64 is what the client read: the stand's frame count a short there, one byte longer than the 435's
        const built = Js5Store.open(join(work, 'build'));
        const newer = built.groupFiles(2, NEWER_SEQUENCE_GROUP).get(rat.standAnimation!)!;
        expect(newer.length).toBe(nativeSequences.get(rat.standAnimation!)!.length + 1);
        expect(decodeSequenceFile(rat.standAnimation!, newer, 'newer')).toEqual(stand);
        // and group 12 is the 435's, for any client that reads only it
        expect(built.read(2, 12)).toEqual(source.read(2, 12));
    }, 300_000);

    it("draws a mod's rat posed by a sequence with frame sounds exactly as the 435 rat in the same pose", async () => {
        let centre: { x: number; y: number } | undefined;
        const draw = async (npcKey: string): Promise<PNG> => {
            const npc = await scene.world.spawnNpc(npcKey, new Position(RAT_AT.x, RAT_AT.y), 'NORTH', 0, null, { respawn: false });
            try {
                await time.advance(3);
                const menu = await player.menuFor(`npc:${npc.worldIndex}`);
                expect(menu.options).toContain('Attack');
                centre ??= menu.screen;
                const shot = PNG.sync.read(readFileSync(await player.screenshot(join(work, 'shots', `${npcKey.replace(':', '_')}.png`))));
                const crop = new PNG({ width: CROP, height: CROP });
                PNG.bitblt(shot, crop, centre.x - CROP / 2, centre.y - CROP / 2, CROP, CROP, 0, 0);
                return crop;
            } finally {
                scene.world.deregisterNpc(npc);
                await time.advance(2);
            }
        };
        const sequence = kindRegistries.sequences.idOf('harness_anim:rat_pose')!;
        expect(await player.animation(sequence)).toMatchObject({ exists: true, frameCount: 1 });
        const twin = await draw('harness_twin:rat');
        const modded = await draw('harness_anim:rat');
        expect(modded.data.equals(twin.data)).toBe(true);
    });
});
