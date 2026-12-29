import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { crc32 } from 'zlib';
import { findSong } from '@engine/config/config-handler';
import type { BossFight, BossOutcome } from '@plugins/bosses/boss-fight';
import { startBossFight } from '@plugins/bosses/boss-fight';
import type { ClientMusic, PlayerChannel } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/**
 * These scenes read the client's music state, which only a client with the music status (client feat/music and later)
 * reports: they run with RUNEJS_MUSIC_CLIENT_DIR set to such a client, and are skipped otherwise, as on a shared jar
 * from before it.
 */
const musicClient = process.env.RUNEJS_MUSIC_CLIENT_DIR;
// A 16-bit sample louder than this is sound, not the silence around it
const AUDIBLE_SAMPLE = 200;
const describeWithMusic = describeNeeding('RUNEJS_MUSIC_CLIENT_DIR');

/** Points the scene's client at the music client for the describe it is called in. */
const useMusicClient = (): void => {
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    beforeAll(() => {
        process.env.RUNEJS_CLIENT_DIR = musicClient;
    });
    afterAll(() => {
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });
};

/**
 * Sir Mordred's theme, end to end, as the client hears it: at Keep Le Faye the client plays Lightwalk; the fight
 * starts and the client loads the theme from its cache (song 700, the bytes of the promises mod) and plays it; the fight is
 * won and Lightwalk comes back. A jingle plays over the music for its own length and the song resumes after it.
 *
 * The client runs its real MIDI player on Java's software synthesizer, headless, recording what it plays to a WAV
 * (the scene's `musicRecording`), so "playing" here is the client's own sequencer running the bytes it loaded.
 */
describeWithMusic('boss music', () => {
    useMusicClient();
    const KEEP = { x: 2758, y: 3402 };
    const LIGHTWALK = 74;
    const THEME_KEY = 'promises:mars_bringer_of_war';
    const FIGHTER = { attack: 60, strength: 60, defence: 99, hitpoints: 99 };
    const JINGLE = 12;

    // Made in beforeAll, so a skipped run leaves nothing behind
    let recordingDir: string;
    let recording: string;
    // Set to a path to keep the client's recording for listening
    const keep = process.env.RUNEJS_MUSIC_KEEP_RECORDING;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let theme: { id: number; bytes: number; crc: number };

    const settle = async (ticks: number): Promise<ClientMusic> => {
        await time.advance(ticks);
        return player.music();
    };

    let atTheKeep: ClientMusic;
    let inTheFight: ClientMusic;
    let afterTheFight: ClientMusic;
    let outcome: BossOutcome | undefined;
    // The client's song through the fight, each change once: the theme, then Lightwalk as the boss falls
    const songsDuringFight: number[] = [];
    let jingleStarted: ClientMusic;
    let jingleOver: ClientMusic;

    beforeAll(async () => {
        recordingDir = mkdtempSync(join(tmpdir(), 'runejs-music-'));
        recording = join(recordingDir, 'mordred.wav');
        scene = await Scene.create({ seed: 435, musicRecording: recording });
        scene.placePlayer({ at: KEEP, skills: FIGHTER });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        const song = findSong(THEME_KEY)!;
        const midi = readFileSync(resolve('data/music', song.file!));
        theme = { id: song.id, bytes: midi.length, crc: crc32(midi) };

        atTheKeep = await settle(5);

        const owner = scene.world.findPlayer(scene.username)!;
        const starting = startBossFight(owner, 'boss:sir_mordred');
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
        }
        const fight: BossFight = await starting;
        fight.outcome.then(result => (outcome = result));
        inTheFight = await settle(2);

        for (let tick = 0; tick < 600 && outcome === undefined; tick++) {
            await time.advance(1);
            if (tick % 5 === 0) {
                const { song } = await player.music();
                if (songsDuringFight[songsDuringFight.length - 1] !== song) {
                    songsDuringFight.push(song);
                }
            }
        }
        afterTheFight = await settle(12);

        owner.music.jingle(`rs:jingle_${JINGLE}`);
        jingleStarted = await settle(2);
        // The jingle lasts 6.3 s, to its last note: 11 ticks of the client's 20 ms cycles, and a few more
        jingleOver = await settle(14);
    }, 900_000);

    afterAll(async () => {
        await scene?.destroy();
        if (keep) {
            // Kept for listening: copied out before the temporary directory goes
            copyFileSync(recording, keep);
        }
        if (recordingDir) {
            rmSync(recordingDir, { recursive: true, force: true });
        }
    });

    it('plays Lightwalk at the keep, through the client player', () => {
        expect(atTheKeep.playerStarted).toBe(true);
        // This server has no soundbank archive, so the client plays as the 435 client did
        expect(atTheKeep.soundbankArchive).toBe(0);
        expect(atTheKeep.soundbank).toBeNull();
        expect(atTheKeep.song).toBe(LIGHTWALK);
        expect(atTheKeep.loaded).toMatchObject({ archive: 6, group: LIGHTWALK });
        expect(atTheKeep.playing).toBe(true);
    });

    it("plays the boss's theme as the fight starts, loaded from the client's cache byte for byte", () => {
        expect(inTheFight.song).toBe(theme.id);
        expect(inTheFight.loaded).toMatchObject({ archive: 6, group: theme.id, bytes: theme.bytes, crc: theme.crc });
        expect(inTheFight.playing).toBe(true);
    });

    it('keeps the theme through the whole fight, and goes back to the area as the boss falls', () => {
        expect(outcome).toBe('won');
        expect(songsDuringFight).toEqual([theme.id, LIGHTWALK]);
    });

    it('brings Lightwalk back when the fight is won', () => {
        expect(afterTheFight.song).toBe(LIGHTWALK);
        expect(afterTheFight.loaded).toMatchObject({ archive: 6, group: LIGHTWALK });
        expect(afterTheFight.playing).toBe(true);
    });

    it('plays a jingle from the jingle archive over the music, then the song again', () => {
        expect(jingleStarted.jingle).toBe(JINGLE);
        expect(jingleStarted.jingleMsLeft).toBeGreaterThan(4000);
        // Not to the end of its file, two seconds on
        expect(jingleStarted.jingleMsLeft).toBeLessThan(6278);
        expect(jingleStarted.song).toBe(LIGHTWALK);
        expect(jingleStarted.loaded).toMatchObject({ archive: 11, group: JINGLE });
        expect(jingleOver.jingle).toBe(-1);
        expect(jingleOver.loaded).toMatchObject({ archive: 6, group: LIGHTWALK });
    });

    it('recorded what the client played', () => {
        expect(atTheKeep.recording).toBe(resolve(recording));
        expect(existsSync(recording)).toBe(true);
        const wav = readFileSync(recording);
        expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
        // Some sound, not 44 bytes of header and silence. How long the file is depends on the wall clock (the recorder
        // writes in real time and the scene runs in lockstep), which a loaded machine shortens, so what is counted is
        // the sound in it: at least 0.05 s of audible samples, and a loud one
        const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, Math.floor((wav.length - 44) / 2));
        const audible = samples.filter(sample => Math.abs(sample) > AUDIBLE_SAMPLE).length;
        const loudest = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
        expect(audible).toBeGreaterThan(44100 * 2 * 0.05);
        expect(loudest).toBeGreaterThan(1000);
    });
});

/**
 * The fight lost: the player dies, the arena closes, and the music is the area's where they wake up, never the
 * boss's. The boss's song is not saved either: logging in again plays the area's song.
 */
describeWithMusic('boss music when the player dies', () => {
    useMusicClient();
    const KEEP = { x: 2758, y: 3402 };
    const WEAK = { attack: 1, strength: 1, defence: 1, hitpoints: 10 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let theme: number;
    let inTheFight: ClientMusic;
    let outcome: BossOutcome | undefined;
    let afterDeath: ClientMusic;
    let areaAfterDeath: number | null;
    let afterRelog: ClientMusic;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 436 });
        scene.placePlayer({ at: KEEP, skills: WEAK });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        theme = findSong('promises:mars_bringer_of_war')!.id;

        const owner = scene.world.findPlayer(scene.username)!;
        const starting = startBossFight(owner, 'boss:sir_mordred');
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
        }
        (await starting).outcome.then(result => (outcome = result));
        await time.advance(2);
        inTheFight = await player.music();
        for (let tick = 0; tick < 300 && outcome === undefined; tick++) {
            await time.advance(1);
        }
        await time.advance(12);
        afterDeath = await player.music();
        const after = scene.world.findPlayer(scene.username)!;
        areaAfterDeath = after.music.areaSongId();

        await scene.relog(time);
        await time.advance(3);
        afterRelog = await player.music();
    }, 900_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('plays the theme while the fight lasts', () => {
        expect(inTheFight.song).toBe(theme);
    });

    it("plays the area's song where the player wakes up", () => {
        expect(outcome).toBe('died');
        expect(areaAfterDeath).not.toBeNull();
        expect(afterDeath.song).toBe(areaAfterDeath);
        expect(afterDeath.song).not.toBe(theme);
    });

    it("plays the area's song after logging in again, never the boss's", () => {
        expect(afterRelog.song).not.toBe(theme);
        expect(afterRelog.song).toBe(areaAfterDeath);
    });
});

/**
 * The game's soundbank in the client's own synthesizer: set RUNEJS_MUSIC_SOUNDBANK to the SF2 (the operator's copy;
 * it is Jagex material and never in the repository), and RUNEJS_MUSIC_CLIENT_DIR. The client plays Lightwalk and the theme through it, with the
 * programs the soundbank lacks played by stand-ins, and what it plays has sound.
 */
const soundbank = process.env.RUNEJS_MUSIC_SOUNDBANK;
describeNeeding('RUNEJS_MUSIC_CLIENT_DIR', 'RUNEJS_MUSIC_SOUNDBANK')('music through the game soundbank', () => {
    useMusicClient();
    const KEEP = { x: 2758, y: 3402 };
    // Made in beforeAll, so a skipped run leaves nothing behind
    let recordingDir: string;
    let recording: string;
    const keep = process.env.RUNEJS_SOUNDBANK_KEEP_RECORDING;

    let scene: Scene;
    let atTheKeep: ClientMusic;
    let inTheFight: ClientMusic;

    beforeAll(async () => {
        recordingDir = mkdtempSync(join(tmpdir(), 'runejs-soundbank-'));
        recording = join(recordingDir, 'soundbank.wav');
        scene = await Scene.create({ seed: 437, musicRecording: recording, soundbank });
        scene.placePlayer({ at: KEEP, skills: { attack: 60, strength: 60, defence: 99, hitpoints: 99 } });
        const { player, time } = await scene.begin();
        await time.advance(5);
        atTheKeep = await player.music();
        const starting = startBossFight(scene.world.findPlayer(scene.username)!, 'boss:sir_mordred');
        for (let tick = 0; tick < 14; tick++) {
            await time.advance(1);
        }
        await starting;
        inTheFight = await player.music();
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
        if (keep) {
            copyFileSync(recording, keep);
        }
        if (recordingDir) {
            rmSync(recordingDir, { recursive: true, force: true });
        }
    });

    it('plays through the soundbank, with stand-ins for what it lacks', () => {
        expect(atTheKeep.soundbank).toBe(resolve(soundbank!));
        // The first soundbank lacks programs 49, 84 and 110 and gets these; a complete one gets none
        for (const standIn of atTheKeep.standIns) {
            expect(['49=48', '84=81', '110=40']).toContain(standIn);
        }
        expect(atTheKeep.song).toBe(74);
        expect(atTheKeep.playing).toBe(true);
    });

    it("plays the boss's theme through it", () => {
        expect(inTheFight.song).toBe(findSong('promises:mars_bringer_of_war')!.id);
        expect(inTheFight.playing).toBe(true);
    });

    it('makes a sound', () => {
        const wav = readFileSync(recording);
        const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, Math.floor((wav.length - 44) / 2));
        expect(samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)).toBeGreaterThan(1000);
    });
});

/**
 * The songs the promises mod keeps for later, with nothing in the game playing them: ::song plays each by its key, and
 * the client loads it from its cache, the mod's MIDI byte for byte.
 */
describeWithMusic('songs a mod keeps, played by ::song', () => {
    useMusicClient();
    const KEYS = ['promises:oppi_fjellet_dark', 'promises:oppi_fjellet_black'];

    let scene: Scene;
    let recordingDir: string;
    const heard: Array<{ key: string; id: number; bytes: number; crc: number; music: ClientMusic }> = [];

    beforeAll(async () => {
        recordingDir = mkdtempSync(join(tmpdir(), 'runejs-mod-songs-'));
        scene = await Scene.create({ seed: 439, musicRecording: join(recordingDir, 'mod-songs.wav') });
        // ::song is an admin's command
        scene.placePlayer({ at: { x: 3222, y: 3218 }, rights: 'admin' });
        const { player, time } = await scene.begin();
        await time.advance(3);
        for (const key of KEYS) {
            const song = findSong(key)!;
            const midi = readFileSync(song.file!);
            await player.say(`::song ${key}`);
            await time.advance(3);
            heard.push({ key, id: song.id, bytes: midi.length, crc: crc32(midi), music: await player.music() });
        }
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
        if (recordingDir) {
            rmSync(recordingDir, { recursive: true, force: true });
        }
    });

    it('knows both songs by their keys and names, at ids of their own', () => {
        expect(findSong('promises:oppi_fjellet_dark')).toMatchObject({ name: 'Oppi fjellet (Dark)', archive: 'song' });
        expect(findSong('promises:oppi_fjellet_black')).toMatchObject({ name: 'Oppi fjellet (Black)', archive: 'song' });
        const ids = heard.map(song => song.id);
        expect(new Set([...ids, findSong('promises:mars_bringer_of_war')!.id]).size).toBe(3);
    });

    it("plays each through ::song, loaded from the client's cache byte for byte", () => {
        for (const song of heard) {
            expect([song.key, song.music.song]).toEqual([song.key, song.id]);
            expect(song.music.loaded).toMatchObject({ archive: 6, group: song.id, bytes: song.bytes, crc: song.crc });
            expect(song.music.playing).toBe(true);
        }
    });
});
