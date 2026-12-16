import { findSong, findSongIdByRegionId, songRegistry } from '@engine/config/config-handler';
import type { Song } from '@engine/config/song-registry';
import { activeWorld } from '@engine/world';
import { World } from '@engine/world/world';
import type { Player } from '@engine/world/actor/player/player';
import { MusicPlayerMode } from '@engine/world/sound/music';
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
 */
export class PlayerMusic {
    private readonly holders: Holder[] = [];
    // Counts the songs sent, so a repeat scheduled for an earlier one does nothing
    private sends = 0;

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
        return true;
    }

    /**
     * The song for where the player is, or the one they chose: what plays when nothing holds the music.
     */
    public areaSongId(): number | null {
        const player = this.player;
        if (player.settings.musicPlayerMode === MusicPlayerMode.AUTO) {
            const regionId = activeWorld.chunkManager.getRegionIdForWorldPosition(player.position);
            const regionSong = findSongIdByRegionId(regionId);
            if (regionSong !== null) {
                return regionSong;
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
        this.sends++;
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

    /**
     * Plays a held song, and plays it again from the start each time it ends while it is still the one held: the 435
     * client plays a song once and then falls silent, and a fight can outlast the song.
     */
    private send(song: Song): void {
        const sent = ++this.sends;
        this.player.showNowPlaying(song.name);
        this.player.outgoingPackets.playSong(song.id);

        const length = songRegistry.lengthMs(song);
        if (!length) {
            return;
        }
        activeWorld.ticks(Math.ceil(length / World.TICK_LENGTH)).then(() => {
            if (sent !== this.sends || this.heldSong !== song) {
                return;
            }
            // The client ignores the song it is already on, so it is told to stop first: the song has ended anyway
            this.player.outgoingPackets.playSong(NO_SONG);
            this.send(song);
        });
    }
}
