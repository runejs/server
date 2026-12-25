/** The 435 client's cycle, in milliseconds: its music fades and pauses are counted in these. */
const CLIENT_CYCLE_MS = 20;

/** The client's volume at each setting of the music volume bar, loudest first (varp type 3): the last one is off. */
const VOLUMES = [255, 192, 128, 64, 0];

/** The cycles of silence the client leaves between stopping one song and starting the next. */
const PAUSE_CYCLES = 20;

/** The client fades a song out by 10 a cycle on a scale on which silence is 3600 below full volume. */
const FADE_STEP = 10;
const FADE_DEPTH = 3600;
const FULL_VOLUME = 256;
const FADE_SCALE = 2000 / Math.log(10);

const isOff = (volumeSetting: number): boolean => !VOLUMES[volumeSetting];

/** How long the client takes to start a new song: the old one fades out first, sooner at a lower volume. */
export const songChangeMs = (volumeSetting: number): number => {
    const level = Math.trunc(0.5 + Math.log(VOLUMES[volumeSetting] / FULL_VOLUME) * FADE_SCALE);
    const fadeCycles = Math.max(Math.trunc((level + FADE_DEPTH) / FADE_STEP), 1);
    return (fadeCycles + PAUSE_CYCLES) * CLIENT_CYCLE_MS;
};

/**
 * When the song a player's client was last sent began, or will begin, to play. The client never says when a song ends,
 * so the server works it out from what the client does with what it is told (its MusicSystem):
 *
 * - a new song starts once the old one has faded out; the song it is already on is ignored;
 * - a jingle stops the song at once, and the song starts over when the jingle's time is up;
 * - turning the volume off stops the song, and turning it on again starts it over.
 *
 * Times are in milliseconds, on any clock the caller keeps to.
 */
export class ClientSong {
    private songId: number | null = null;
    private startsAt: number | null = null;

    /** The song the client is on, whether or not it has ended. */
    public get id(): number | null {
        return this.songId;
    }

    public sent(songId: number, now: number, volumeSetting: number): void {
        if (songId === this.songId) {
            return;
        }
        this.songId = songId;
        if (isOff(volumeSetting)) {
            this.startsAt = null;
        } else if (this.startsAt === null || this.startsAt <= now) {
            this.startsAt = now + songChangeMs(volumeSetting);
        }
        // Otherwise an earlier song is still fading out, or a jingle playing: this one starts when that is over
    }

    /** The client was told to stop and then sent its song again: it starts over with no fade. */
    public restarted(now: number): void {
        this.startsAt = now + PAUSE_CYCLES * CLIENT_CYCLE_MS;
    }

    public jingleSent(lengthMs: number, now: number, volumeSetting: number): void {
        if (!isOff(volumeSetting)) {
            this.startsAt = now + lengthMs;
        }
    }

    public volumeChanged(from: number, to: number, now: number): void {
        if (isOff(to)) {
            this.startsAt = null;
        } else if (isOff(from)) {
            this.startsAt = now;
        }
    }

    /** When a song this long ends, or null when the client is not playing one. */
    public endsAt(lengthMs: number): number | null {
        return this.songId === null || this.startsAt === null ? null : this.startsAt + lengthMs;
    }
}
