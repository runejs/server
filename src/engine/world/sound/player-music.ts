import { findSong, findSongIdAt, songRegistry } from '@engine/config/config-handler';
import type { Song } from '@engine/config/song-registry';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { ClientSong } from '@engine/world/sound/client-song';
import { MusicPlayerLoopMode, MusicPlayerMode } from '@engine/world/sound/music';
import { World } from '@engine/world/world';
import { logger } from '@runejs/common';

// The song id that tells the client to stop its song (65535 on the wire)
const NO_SONG = 0xffff;

/**
 * Music something has taken over for a while: a boss fight, a cutscene. Release it when that is over.
 */
export interface MusicHold {
    /** Plays another song under the same hold: a boss's next phase. */
    change(songKey: string): void;
    /**
     * Gives the music back. With `lingerTicks`, the song plays on that long first, so a hold taken right after (a
     * cutscene leading into a fight) carries on without the area's song cutting in between.
     */
    release(options?: { lingerTicks?: number }): void;
}

interface Holder {
    song: Song;
}

/**
 * The music a player hears: the area's song (or the one they chose in the music tab), unless something holds the
 * music. While a hold is taken, region changes still unlock tracks and record the area's song, but nothing plays
 * over the held song. Releasing the last hold plays the area's song again (the chosen one in manual mode). Holds are
 * never saved: a player logging in mid-fight hears the area, never a boss.
 *
 * The 435 client plays a song once and then falls silent, and does not say so. A song is sent again as it ends while the
 * music tab's LOOP is on: "When music looping is enabled, the same track that is playing is repeated when it ends. This
 * button can be toggle on and off and can be used in either Auto or Manual mode" (Jagex's manual, article 2006, archived
 * 20 December 2006). A held song is always repeated, as a fight can outlast it.
 */
// UNVERIFIED (MT-32): the manual does not say what LOOP does when it is turned on after the song has ended: here, nothing
// until the next song. Nor whether it repeats what is not on the music tab, as a church organ's piece: here, it does.
export class PlayerMusic {
    private readonly holders: Holder[] = [];
    private readonly clientSong = new ClientSong();
    // Counts the repeats planned, so one planned before the song, a jingle or the volume changed does nothing
    private plans = 0;

    public constructor(private readonly player: Player) {}

    /** Whether something holds the music now. */
    public get held(): boolean {
        return this.holders.length > 0;
    }

    /** The song being held, if any. */
    public get heldSong(): Song | null {
        return this.holders.length ? this.holders[this.holders.length - 1].song : null;
    }

    /**
     * Takes the music over with a song from the song archive, and plays it at once. The most recent hold is the one
     * heard. Returns null (and holds nothing) for a key that names no song.
     */
    public hold(songKey: string): MusicHold | null {
        const song = this.songFor(songKey);
        if (!song) {
            return null;
        }
        const holder: Holder = { song };
        this.holders.push(holder);
        this.send(song);

        let released = false;
        return {
            change: (key: string) => {
                const next = this.songFor(key);
                if (released || !next) {
                    return;
                }
                holder.song = next;
                if (this.holders[this.holders.length - 1] === holder) {
                    this.send(next);
                }
            },
            release: options => {
                if (released) {
                    return;
                }
                released = true;
                const linger = options?.lingerTicks ?? 0;
                if (linger <= 0) {
                    this.drop(holder);
                    return;
                }
                // A hold taken meanwhile is the one heard, so this one then goes without a sound
                activeWorld.ticks(linger).then(() => this.drop(holder));
            },
        };
    }

    /**
     * Plays a jingle over the music. The client plays it for as long as the jingle lasts and then goes back to the
     * song it has been told to play, which may have changed meanwhile.
     */
    public jingle(jingleKey: string): boolean {
        const jingle = findSong(jingleKey);
        if (!jingle || jingle.archive !== 'jingle') {
            logger.warn(`[music] ${jingleKey} is not a jingle`);
            return false;
        }
        const length = songRegistry.lengthMs(jingle);
        if (length === null) {
            return false;
        }
        this.player.outgoingPackets.playQuickSong(jingle.id, length);
        this.clientSong.jingleSent(length, this.now, this.player.settings.musicVolume);
        this.planRepeat();
        return true;
    }

    /**
     * Sends the client a song by its id, whatever holds the music. For the area's song or the player's choice, which a
     * hold goes before and which is remembered, use the player's playSong.
     */
    public play(songId: number): void {
        this.player.outgoingPackets.playSong(songId);
        this.clientSong.sent(songId, this.now, this.player.settings.musicVolume);
        this.planRepeat();
    }

    /** The player moved the music volume bar from this setting to the one they have now. */
    public volumeChanged(from: number): void {
        this.clientSong.volumeChanged(from, this.player.settings.musicVolume, this.now);
        this.planRepeat();
    }

    /**
     * The song for where the player is, or the one they chose: what plays when nothing holds the music.
     */
    public areaSongId(): number | null {
        const player = this.player;
        if (player.settings.musicPlayerMode === MusicPlayerMode.AUTO) {
            const placeSong = findSongIdAt(player.position);
            if (placeSong !== null) {
                return placeSong;
            }
        }
        const chosen = player.savedMetadata['currentSongIdPlaying'];
        return typeof chosen === 'number' ? chosen : null;
    }

    private drop(holder: Holder): void {
        const index = this.holders.indexOf(holder);
        if (index < 0) {
            return;
        }
        const wasHeard = index === this.holders.length - 1;
        this.holders.splice(index, 1);
        if (!wasHeard) {
            return;
        }
        const next = this.heldSong;
        if (next) {
            this.send(next);
            return;
        }
        this.plans++;
        const area = this.areaSongId();
        if (area !== null) {
            this.player.playSong(area);
        }
    }

    private songFor(key: string): Song | null {
        const song = findSong(key);
        if (!song || song.archive !== 'song') {
            logger.warn(`[music] ${key} is not a song`);
            return null;
        }
        return song;
    }

    private send(song: Song): void {
        this.player.showNowPlaying(song.name);
        this.play(song.id);
    }

    private get now(): number {
        return activeWorld.currentTick * World.TICK_LENGTH;
    }

    /** Whether the song the client is on starts over when it ends. Asked as it ends: LOOP may be turned on meanwhile. */
    private get repeats(): boolean {
        return this.held || this.player.settings.musicPlayerLoopMode === MusicPlayerLoopMode.ON;
    }

    /** Plans the repeat of the song the client is on for when it ends, in place of any planned before. */
    private planRepeat(): void {
        const plan = ++this.plans;
        const songId = this.clientSong.id;
        const song = songId === null ? null : findSong(`rs:song_${songId}`);
        const length = song && songRegistry.lengthMs(song);
        const endsAt = length ? this.clientSong.endsAt(length) : null;
        if (songId === null || endsAt === null || endsAt <= this.now) {
            return;
        }
        activeWorld.ticks(Math.ceil((endsAt - this.now) / World.TICK_LENGTH)).then(() => {
            if (plan !== this.plans || !this.player.inWorld || !this.repeats) {
                return;
            }
            // The client ignores the song it is already on, so it is told to stop first: the song has ended anyway
            this.player.outgoingPackets.playSong(NO_SONG);
            this.player.outgoingPackets.playSong(songId);
            this.clientSong.restarted(this.now);
            this.planRepeat();
        });
    }
}
