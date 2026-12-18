import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { decodeNpcFile } from '@engine/cache/npc-codec';
import { frameFramemap } from '@engine/cache/rewriters';
import { SequenceDefinition, decodeSequenceFile, encodeSequenceFile } from '@engine/cache/sequence-codec';
import { kindRegistries, modCacheGroups } from '@engine/config/config-handler';
import { CACHE_KINDS } from '@engine/config/kind-registries';
import { Position } from '@engine/world/position';
import { PNG } from 'pngjs';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A mod's model, frames and sequence on an NPC (docs/MODS.md#cache). The mods are made here from the 435's rat
 * (NPC 47): harness_anim brings a copy of its model, its stand's frame group and that group's framemap, under their
 * 435 numbers as their source numbers, so every one clashes and is renumbered, the frames' framemap rewritten with
 * them, and a sequence holding one pose. harness_twin brings no raw files: its sequence holds the same pose from the
 * 435's own frame group, on the 435's own model. With everything right, the mod's rat and the twin are drawn the same,
 * pixel for pixel, on the same tile in the same scene; a rat with no pose, the control, is drawn otherwise.
 */
describe("a mod's model, frames and sequence", () => {
    const SEED = 63;
    const AT = { x: 3222, y: 3218 };
    const RAT_AT = { x: 3222, y: 3216 };
    const RAT = 47;
    /** The pose both sequences hold: a frame partway through the rat's stand. */
    const POSE = 32;
    /** The square cut around the rat, in pixels. */
    const CROP = 64;

    const work = mkdtempSync(join(tmpdir(), 'runejs-mod-cache-'));
    const dataDir = join(work, 'data');
    const modsDir = join(work, 'mods');
    const shots = join(work, 'shots');

    const source = Js5Store.open('cache');
    const rat = decodeNpcFile(RAT, source.groupFiles(2, 9).get(RAT)!);
    const stand = decodeSequenceFile(rat.standAnimation!, source.groupFiles(2, 12).get(rat.standAnimation!)!, '435');
    const pose = stand.frames![POSE];
    const frameGroup = Math.floor(pose.frame / 65536);
    const frames = source.groupFiles(0, frameGroup);
    const framemap = frameFramemap(frames.get(pose.frame % 65536)!);
    const model = rat.models![0];

    const write = (path: string, contents: string | Buffer) => {
        mkdirSync(join(path, '..'), { recursive: true });
        writeFileSync(path, contents);
    };
    const manifest = (namespace: string, cache: boolean, dependsOn?: Record<string, string>) =>
        JSON.stringify({
            namespace,
            description: 'A rat for the M4 scene',
            version: '1.0.0',
            author: 'rune-js-cache-data',
            ...(dependsOn ? { depends_on: dependsOn } : {}),
            includes: { configs: true, hooks: false, cache },
            // Both bring a sequence, which only group 64 holds: the newer format's
            requires: { sequence_format: 'newer' },
        });
    const posed = (cache: object) => ({
        cache: { name: 'Rat', size: 1, combat_level: 1, options: [null, 'Attack', null, null, null], ...cache },
    });
    const poseSequence = () =>
        encodeSequenceFile(Object.assign(new SequenceDefinition(), { gameId: 0, frames: [{ length: 5, frame: pose.frame }] }), 'newer');

    beforeAll(() => {
        cpSync('data', dataDir, { recursive: true });
        mkdirSync(shots, { recursive: true });
        const anim = join(modsDir, 'harness_anim');
        write(join(anim, 'mod.json'), manifest('harness_anim', true));
        write(join(anim, 'cache', 'models', 'rat.dat'), source.groupFiles(7, model).get(0)!);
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
        write(join(twin, 'mod.json'), manifest('harness_twin', true));
        write(join(twin, 'cache', 'sequences', 'rat_pose.dat'), poseSequence());
        write(
            join(twin, 'config', 'npcs', 'rats.json'),
            JSON.stringify({
                'harness_twin:rat': posed({ models: [model], animations: { stand: 'harness_twin:rat_pose' } }),
                'harness_twin:unposed_rat': posed({ models: [model] }),
            }),
        );
    });

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    /** Where on screen the first rat was found: every crop is taken around it, so all three are cut alike. */
    let centre: { x: number; y: number } | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, dataDir, builtCacheDir: join(work, 'build'), modsDir, sequenceFormat: 'newer' });
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        // Only the rats drawn here: Lumbridge's own NPCs wander, and one passing through a crop would differ
        scene.removeNpcsInView(RAT_AT);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    /**
     * The rat drawn on RAT_AT: spawned there, found on screen by its menu (a rat whose model did not load has none),
     * cut out of a screenshot around the first rat's point, then taken away again. The camera keeps the yaw it got at
     * login for the whole scene, so each rat is seen alike.
     */
    const draw = async (npcKey: string): Promise<PNG> => {
        const npc = await scene.world.spawnNpc(npcKey, new Position(RAT_AT.x, RAT_AT.y), 'NORTH', 0, null, { respawn: false });
        try {
            await time.advance(3);
            const menu = await player.menuFor(`npc:${npc.worldIndex}`);
            expect(menu.options).toContain('Attack');
            centre ??= menu.screen;
            const shot = PNG.sync.read(readFileSync(await player.screenshot(join(shots, `${npcKey.replace(':', '_')}.png`))));
            const crop = new PNG({ width: CROP, height: CROP });
            PNG.bitblt(shot, crop, centre.x - CROP / 2, centre.y - CROP / 2, CROP, CROP, 0, 0);
            return crop;
        } finally {
            scene.world.deregisterNpc(npc);
            await time.advance(2);
        }
    };
    const differing = (a: PNG, b: PNG): number => {
        let count = 0;
        for (let i = 0; i < a.data.length; i += 4) {
            if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) {
                count++;
            }
        }
        return count;
    };

    let twin: PNG;

    it('are numbered past the 435s where theirs clash, and the client reads the sequence', async () => {
        // Each clashes with the 435's, so each moves past the 435's and past every number registered before it
        const modelId = kindRegistries.models.idOf('harness_anim:rat')!;
        const framemapId = kindRegistries.framemaps.idOf('harness_anim:rat')!;
        const frameGroup = kindRegistries.frames.idOf('harness_anim:rat')!;
        expect(modelId).toBeGreaterThanOrEqual(CACHE_KINDS.models.native);
        expect(framemapId).toBeGreaterThanOrEqual(CACHE_KINDS.framemaps.native);
        expect(frameGroup).toBeGreaterThanOrEqual(CACHE_KINDS.frames.native);
        // The frames moved with them, their framemap rewritten, and the pose names the frames where they went
        expect(modCacheGroups.frames.get(frameGroup)!.size).toBe(frames.size);
        expect([...new Set([...modCacheGroups.frames.get(frameGroup)!.values()].map(frameFramemap))]).toEqual([framemapId]);
        const sequence = kindRegistries.sequences.idOf('harness_anim:rat_pose')!;
        expect(modCacheGroups.sequences.get(sequence)!.frames).toEqual([{ length: 5, frame: frameGroup * 65536 + (pose.frame % 65536) }]);
        expect(await player.animation(sequence)).toMatchObject({ exists: true, frameCount: 1 });
    });

    it("are drawn exactly as the 435's own rat in the same pose", async () => {
        twin = await draw('harness_twin:rat');
        const modded = await draw('harness_anim:rat');
        expect(differing(modded, twin)).toBe(0);
    });

    it('and the pose is what makes the drawing: an unposed rat is drawn otherwise', async () => {
        const unposed = await draw('harness_twin:unposed_rat');
        expect(differing(unposed, twin)).toBeGreaterThan(20);
    });
});
