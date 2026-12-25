import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import type { ClientMusic, PlayerChannel } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/**
 * The game's soundbank served as cache archive 13: the server builds it from its config's `soundbankPath`, and a
 * client that starts without it fetches it through the update server, joins its groups, and plays the music through
 * it, the system's MIDI device no longer involved.
 *
 * Needs the SF2 (Jagex material, never in the repository) in RUNEJS_SOUNDBANK_FILE, and a client that takes the
 * soundbank from archive 13 (client feat/music befaf0cd or later) in RUNEJS_SOUNDBANK_CLIENT_DIR.
 */
const soundbankFile = process.env.RUNEJS_SOUNDBANK_FILE;
const soundbankClient = process.env.RUNEJS_SOUNDBANK_CLIENT_DIR;
const describeWithSoundbank = describeNeeding('RUNEJS_SOUNDBANK_FILE', 'RUNEJS_SOUNDBANK_CLIENT_DIR');

describeWithSoundbank('the game soundbank, from cache archive 13', () => {
    const KEEP = { x: 2758, y: 3402 };
    const LIGHTWALK = 74;
    /** The client fetches 24 groups of up to 950 KB after it starts: ample ticks for that, polled. */
    const FETCH_TICKS = 200;

    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    const workDir = mkdtempSync(join(tmpdir(), 'runejs-soundbank-'));
    const recording = join(workDir, 'soundbank.wav');
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let music: ClientMusic;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = soundbankClient;
        // A build of its own (the shared build keeps no soundbank), and a client that starts from the unbuilt source
        // cache, so archive 13 comes to it only through the update server.
        scene = await Scene.create({
            seed: 439,
            musicRecording: recording,
            builtCacheDir: join(workDir, 'build'),
            clientCache: 'source',
            soundbankPath: soundbankFile,
        });
        scene.placePlayer({ at: KEEP });
        ({ player, time } = await scene.begin());
        music = await player.music();
        for (let tick = 0; tick < FETCH_TICKS && !(music.soundbank && music.playing); tick++) {
            await time.advance(1);
            music = await player.music();
        }
    }, 900_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(workDir, { recursive: true, force: true });
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    it('is built from the config as archive 13, its groups the file in order', () => {
        const built = Js5Store.open(join(workDir, 'build'));
        const groups = [...built.referenceTable(13).groups.keys()].sort((a, b) => a - b);
        expect(groups).toEqual(groups.map((_, i) => i));
        const joined = Buffer.concat(groups.map(group => built.groupFiles(13, group).get(0)!));
        expect(joined.equals(readFileSync(resolve(soundbankFile!)))).toBe(true);
    });

    it('is fetched by the client, which plays the area music through it', () => {
        expect(music.soundbankArchive).toBe(1);
        expect(music.soundbank).toBe('cache archive 13');
        expect(music.song).toBe(LIGHTWALK);
        expect(music.playing).toBe(true);
    });

    it('makes a sound', () => {
        const wav = readFileSync(recording);
        const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, Math.floor((wav.length - 44) / 2));
        expect(samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)).toBeGreaterThan(1000);
    });
});
