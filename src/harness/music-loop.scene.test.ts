import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findMusicTrack } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { widgetScripts } from '@engine/world/config/widget';
import { Position } from '@engine/world/position';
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
});
