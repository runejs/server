import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { PlayerChannel, SoundbankNote } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';

/**
 * The game soundbank's drum kits, as the client plays them: every General MIDI drum key (35-81) on every kit the game's
 * songs may select makes a sound. The soundbanks made from OSRS's patches have kits that cover only some keys (the
 * first one's brush, electronic and 808 kits silenced the drums of 29 songs; the second one's standard kit lacks keys
 * 31-34 and 67), and the client fills them as Roland GS did (SoundFontKits). A kit a soundbank lacks falls back to the
 * standard kit, so the same kits are asked of any soundbank.
 *
 * Runs with RUNEJS_MUSIC_CLIENT_DIR (a client with the music status and the soundbank probe) and
 * RUNEJS_MUSIC_SOUNDBANK (an SF2: Jagex material, never in the repository); skipped otherwise.
 */
const musicClient = process.env.RUNEJS_MUSIC_CLIENT_DIR;
const soundbank = process.env.RUNEJS_MUSIC_SOUNDBANK;

describeNeeding('RUNEJS_MUSIC_CLIENT_DIR', 'RUNEJS_MUSIC_SOUNDBANK')('drum kits through the game soundbank', () => {
    // The standard, room, power, electronic, 808, jazz, brush, orchestra and SFX kits of GS, and OSRS's kit 1
    const KITS = [0, 1, 8, 16, 24, 25, 32, 40, 48, 56];
    const FIRST_KEY = 35;
    const LAST_KEY = 81;
    // Well under the quietest drum the soundbanks play at velocity 100 (a few hundred), well over silence
    const AUDIBLE = 30;

    let scene: Scene;
    let player: PlayerChannel;
    let recordingDir: string;
    let measured: Array<SoundbankNote & { rms: number }>;
    const clientDir = process.env.RUNEJS_CLIENT_DIR;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = musicClient;
        recordingDir = mkdtempSync(join(tmpdir(), 'runejs-kits-'));
        scene = await Scene.create({ seed: 438, musicRecording: join(recordingDir, 'kits.wav'), soundbank });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const begun = await scene.begin();
        player = begun.player;
        for (let tick = 0; tick < 20 && (await player.music()).playerState !== 'started'; tick++) {
            await begun.time.advance(1);
        }
        const notes: SoundbankNote[] = [];
        for (const kit of KITS) {
            for (let key = FIRST_KEY; key <= LAST_KEY; key++) {
                notes.push({ channel: 9, program: kit, key });
            }
        }
        measured = await player.soundbankProbe(notes);
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
        process.env.RUNEJS_CLIENT_DIR = clientDir;
        if (recordingDir) {
            rmSync(recordingDir, { recursive: true, force: true });
        }
    });

    it('measures every key of every kit', () => {
        expect(measured).toHaveLength(KITS.length * (LAST_KEY - FIRST_KEY + 1));
    });

    it('plays every General MIDI drum key on every kit', () => {
        const silent = measured.filter(note => note.rms < AUDIBLE).map(note => `kit ${note.program} key ${note.key}`);
        expect(silent).toEqual([]);
    });
});
