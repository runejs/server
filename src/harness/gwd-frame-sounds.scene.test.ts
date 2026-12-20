import { cpSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { kindRegistries } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import { describeWithLockedMod, lockedMod } from './locked-mods';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The sounds in a sequence's own frames, which the client plays as the animation reaches the frame (no packet
 * carries them): General Graardor's punch on frame 7 of his attack and the clang on frame 8 of his smash, each an area
 * sound heard 15 tiles away, as OSRS plays them (research/GWD-RESEARCH.md: frame sounds 3843 in 7018, 3889 in 7021).
 * The mod brings both sounds under numbers of its own; the client reports each sound it plays from a frame.
 *
 * First his two animations are played on him as his attacks send them, outside a fight, so the client's part is
 * checked on its own from outside his room; then in his room, in the fight, both are heard from his own attacks.
 */
describeWithLockedMod('gwd', lockedMod('gwd'))("General Graardor's frame sounds", () => {
    let work: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        work = mkdtempSync(join(tmpdir(), 'runejs-gwd-frame-sounds-'));
        cpSync('data', join(work, 'data'), { recursive: true });
        scene = await Scene.create({ seed: 67, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build'), sequenceFormat: 'newer' });
        // Outside his door, east of the stronghold: he is in sight, and he and his bodyguards stay in their room
        scene.placePlayer({ at: { x: 2862, y: 5354, level: 2 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    const heardWhile = async (sequence: number): Promise<Observation[]> => {
        const graardor = scene.world.npcList.find(npc => npc?.key === 'gwd:general_graardor')!;
        graardor.playAnimation(sequence);
        const heard: Observation[] = [];
        for (let tick = 0; tick < 4; tick++) {
            heard.push(...(await time.advance(1)).observations.filter(o => o.type === 'sound.frame'));
        }
        return heard;
    };

    it('plays his punch from frame 7 of his attack', async () => {
        const graardor = (await player.look(15)).entities.find(e => e.type === 'npc' && e.name === 'General Graardor')!;
        const heard = await heardWhile(kindRegistries.sequences.idOf('gwd:general_graardor_attack')!);
        expect(heard).toContainEqual(
            expect.objectContaining({
                actor: graardor.ref,
                soundId: kindRegistries.sounds.idOf('gwd:godwars_bandos_avatar_punch'),
                sequence: kindRegistries.sequences.idOf('gwd:general_graardor_attack'),
                frame: 7,
                loops: 1,
                radius: 15,
            }),
        );
    });

    it('plays the clang from frame 8 of his smash, once', async () => {
        const graardor = (await player.look(15)).entities.find(e => e.type === 'npc' && e.name === 'General Graardor')!;
        const clang = kindRegistries.sounds.idOf('gwd:godwars_avatar_clang_and_bang');
        const heard = await heardWhile(kindRegistries.sequences.idOf('gwd:general_graardor_smash')!);
        const clangs = heard.filter(o => o.actor === graardor.ref && o.soundId === clang);
        expect(clangs).toEqual([
            expect.objectContaining({ sequence: kindRegistries.sequences.idOf('gwd:general_graardor_smash'), frame: 8, loops: 1, radius: 15 }),
        ]);
    });

    it('plays both in the fight, from his own attacks', async () => {
        const me = () => scene.world.findPlayer(scene.username)!;
        me().teleport(new Position(2868, 5358, 2));
        const punch = kindRegistries.sounds.idOf('gwd:godwars_bandos_avatar_punch');
        const clang = kindRegistries.sounds.idOf('gwd:godwars_avatar_clang_and_bang');
        const graardor = (await player.look(15)).entities.find(e => e.type === 'npc' && e.name === 'General Graardor')!;
        const fromHim: Observation[] = [];
        // His attacks come every six ticks, one in three a smash; the player is kept standing
        for (let tick = 0; tick < 90 && !(fromHim.some(o => o.soundId === punch) && fromHim.some(o => o.soundId === clang)); tick++) {
            me().skills.setLevel('hitpoints', 99);
            const { observations } = await time.advance(1);
            fromHim.push(...observations.filter(o => o.type === 'sound.frame' && o.actor === graardor.ref));
        }
        expect(fromHim).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ soundId: punch, frame: 7 }),
                expect.objectContaining({ soundId: clang, frame: 8 }),
            ]),
        );
    }, 120_000);
});
