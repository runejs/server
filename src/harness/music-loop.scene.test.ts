import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findMusicTrack, findSong, songRegistry } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { widgetScripts } from '@engine/world/config/widget';
import { Position } from '@engine/world/position';
import { World } from '@engine/world/world';
import type { ClientMusic, PlayerChannel } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/** Records the songs the server sends a player, by id. */
const recordSongs = (actor: Player): number[] => {
    const sent: number[] = [];
    const playSong = actor.outgoingPackets.playSong.bind(actor.outgoingPackets);
    actor.outgoingPackets.playSong = (id: number) => {
        sent.push(id);
        playSong(id);
    };
    return sent;
};

/**
 * The music tab's LOOP button, as the client hears it: "When music looping is enabled, the same track that is playing is
 * repeated when it ends. This button can be toggle on and off and can be used in either Auto or Manual mode" (Jagex's
 * manual, article 2006, archived 20 December 2006). The client's own MIDI player says whether anything is playing; it
 * keeps to the wall clock while the scene's ticks do not, so the scene waits for a song to end there first, and then
 * lets the ticks go by at which the server has it ended.
 */
describeNeeding('RUNEJS_MUSIC_CLIENT_DIR')('the LOOP button of the music tab', () => {
    const MUSIC_TAB = 13;
    const TAB = 239;
    const LOOP = `widget:${(TAB << 16) | 251}`;
    const OPTIONS_TAB = 11;
    const MUSIC_OFF = `widget:${(261 << 16) | 11}`;
    const MUSIC_LOUDEST = `widget:${(261 << 16) | 15}`;
    const CLIENT_STOP = 0xffff;
    /** The two shortest songs of the tab: 82 seconds each. */
    const JUNGLY = 117;
    const GNOME_VILLAGE = 33;
    const GNOME_VILLAGE_AT = { x: 38 * 64 + 32, y: 53 * 64 + 32 };
    /** More than the fade before a song and 82 seconds of it, and less than two rounds. */
    const PAST_THE_END = 160;
    const SONG_WAIT_MS = 120_000;

    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let recordingDir: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: number[];

    const actor = (): Player => scene.world.findPlayer(scene.username)!;
    const lit = async (): Promise<boolean> => (await player.varp(widgetScripts.musicPlayerLoop)).value === 1;

    /** Waits, with the world standing still, for the client to have played its song to the end. */
    const playedOut = async (): Promise<ClientMusic> => {
        const deadline = Date.now() + SONG_WAIT_MS;
        for (;;) {
            const music = await player.music();
            if (!music.playing || Date.now() > deadline) {
                return music;
            }
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    };

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_MUSIC_CLIENT_DIR;
        recordingDir = mkdtempSync(join(tmpdir(), 'runejs-music-loop-'));
        scene = await Scene.create({ seed: 440, musicRecording: join(recordingDir, 'loop.wav') });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
        actor().musicTracks.push(JUNGLY);
        sent = recordSongs(actor());
        await player.openTab(MUSIC_TAB);
        await time.advance(1);
    }, 300_000);

    afterAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = clientDir;
        await scene?.destroy();
        if (recordingDir) {
            rmSync(recordingDir, { recursive: true, force: true });
        }
    });

    it('is dark for a new player, and a song picked by hand plays once', async () => {
        expect(await lit()).toBe(false);
        const button = `widget:${(TAB << 16) | findMusicTrack(JUNGLY)!.musicTabButtonId}`;
        await player.scroll(button);
        await player.click(button);
        await time.advance(20);
        expect(await player.music()).toMatchObject({ song: JUNGLY, playing: true, loaded: { group: JUNGLY, loop: false } });
        expect((await playedOut()).playing).toBe(false);
        await time.advance(PAST_THE_END);
        expect((await player.music()).playing).toBe(false);
        expect(sent).toEqual([JUNGLY]);
    }, 300_000);

    it('lights up when clicked, and a song that starts by walking into an area is then repeated as it ends', async () => {
        await player.click(LOOP);
        await time.advance(2);
        expect(await lit()).toBe(true);
        await player.click(`widget:${(TAB << 16) | 180}`);
        await time.advance(2);
        sent.length = 0;
        actor().teleport(new Position(GNOME_VILLAGE_AT.x, GNOME_VILLAGE_AT.y, 0));
        await time.advance(20);
        expect(await player.music()).toMatchObject({ song: GNOME_VILLAGE, playing: true });
        expect((await playedOut()).playing).toBe(false);
        await time.advance(PAST_THE_END);
        expect(sent).toEqual([GNOME_VILLAGE, CLIENT_STOP, GNOME_VILLAGE]);
        expect(await player.music()).toMatchObject({ song: GNOME_VILLAGE, playing: true });
    }, 300_000);

    it('is still on after logging out and in, and goes dark when clicked again', async () => {
        await scene.relog(time);
        await time.advance(3);
        expect(await lit()).toBe(true);
        sent = recordSongs(actor());
        await time.advance(PAST_THE_END);
        expect(sent).toEqual([CLIENT_STOP, GNOME_VILLAGE]);
        await player.openTab(MUSIC_TAB);
        await time.advance(1);
        await player.click(LOOP);
        await time.advance(PAST_THE_END * 2);
        expect(await lit()).toBe(false);
        expect(sent).toEqual([CLIENT_STOP, GNOME_VILLAGE]);
    }, 300_000);

    /**
     * A song held as a boss fight holds its own, with LOOP dark, in ticks from when it was sent. A short one, for the
     * suite's sake: Sir Mordred's theme, close to five minutes, went through this same case on 23 December 2026.
     */
    it('plays a held song to its end before it is repeated, and counts anew when the volume is turned off and on', async () => {
        const held = findSong(`rs:song_${JUNGLY}`)!;
        const songTicks = songRegistry.lengthMs(held)! / World.TICK_LENGTH;
        // The client starts it 7.58 s after it is sent: 359 cycles of 20 ms to fade the old song out, and 20 of silence
        const startTicks = 7580 / World.TICK_LENGTH;
        // With the last song played out, the fade is silent, so the client itself shows when the new one starts
        expect((await playedOut()).playing).toBe(false);

        const ticks: number[] = [];
        const playSong = actor().outgoingPackets.playSong;
        const start = scene.world.currentTick;
        actor().outgoingPackets.playSong = (id: number) => {
            if (id === held.id) {
                ticks.push(scene.world.currentTick - start);
            }
            playSong(id);
        };
        const hold = actor().music.hold(held.key)!;
        let silentTicks = 0;
        do {
            await time.advance(1);
            silentTicks++;
        } while (!(await player.music()).playing && silentTicks < 30);
        expect(silentTicks).toBeGreaterThanOrEqual(Math.floor(startTicks));
        expect(silentTicks).toBeLessThanOrEqual(Math.ceil(startTicks) + 1);

        expect((await playedOut()).playing).toBe(false);
        const repeatAt = Math.ceil(startTicks + songTicks);
        await time.advance(repeatAt - silentTicks - 2);
        expect(ticks).toEqual([0]);
        await time.advance(6);
        expect(ticks).toEqual([0, repeatAt]);
        expect(await player.music()).toMatchObject({ song: held.id, playing: true });

        await player.openTab(OPTIONS_TAB);
        await time.advance(1);
        await player.click(MUSIC_OFF);
        await time.advance(2);
        expect(await player.music()).toMatchObject({ volume: 0, playing: false });
        await player.click(MUSIC_LOUDEST);
        await time.advance(2);
        const on = scene.world.currentTick - start;
        expect(await player.music()).toMatchObject({ song: held.id, volume: 255, playing: true });
        await time.advance(Math.ceil(songTicks) + 2);
        expect(ticks).toHaveLength(3);
        expect(Math.abs(ticks[2] - on - songTicks)).toBeLessThanOrEqual(3);

        hold.release();
        await time.advance(2);
        expect((await player.music()).song).toBe(GNOME_VILLAGE);
    }, 300_000);
});
