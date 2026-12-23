import type { Player } from '@engine/world/actor/player/player';
import { ClientSong, songChangeMs } from './client-song';
import { MusicPlayerLoopMode, MusicPlayerMode } from './music';
import { PlayerMusic } from './player-music';

const LIGHTWALK = { key: 'rs:lightwalk', id: 74, name: 'Lightwalk', archive: 'song' };
const THEME = { key: 'test:theme', id: 700, name: 'Theme', archive: 'song' };
const JINGLE = { key: 'rs:jingle_12', id: 12, name: 'Jingle 12', archive: 'jingle' };
const SONGS = [LIGHTWALK, THEME, JINGLE];
const SONG_MS = 60_000;
const JINGLE_MS = 6_000;
const STOP = 0xffff;
const TICK_MS = 600;
const VOLUME_OFF = 4;

const mockClock = { tick: 0, waiting: [] as Array<{ at: number; done: () => void }> };

jest.mock('@engine/world/world', () => ({ World: { TICK_LENGTH: 600 } }));
jest.mock('@engine/world', () => ({
    activeWorld: {
        get currentTick() {
            return mockClock.tick;
        },
        ticks: (count: number) => new Promise<void>(done => mockClock.waiting.push({ at: mockClock.tick + count, done })),
    },
}));
jest.mock('@engine/config/config-handler', () => ({
    findSong: (key: string) => SONGS.find(song => song.key === key || key === `rs:song_${song.id}`) ?? null,
    findSongIdAt: () => 74,
    songRegistry: { lengthMs: (song: { archive: string }) => (song.archive === 'jingle' ? JINGLE_MS : SONG_MS) },
}));

const advance = async (ticks: number): Promise<void> => {
    for (let i = 0; i < ticks; i++) {
        mockClock.tick++;
        for (const waiter of mockClock.waiting.filter(({ at }) => at <= mockClock.tick)) {
            mockClock.waiting.splice(mockClock.waiting.indexOf(waiter), 1);
            waiter.done();
        }
        await new Promise(setImmediate);
    }
};

const FIRST_PLAY_TICKS = Math.ceil((songChangeMs(0) + SONG_MS) / TICK_MS);

describe('the song a client is on', () => {
    it('starts when the old one has faded out, sooner at a lower volume', () => {
        expect([0, 1, 2, 3].map(songChangeMs)).toEqual([7580, 7100, 6380, 5180]);
    });

    it('is not started over by being sent again', () => {
        const song = new ClientSong();
        song.sent(74, 0, 0);
        song.sent(74, 30_000, 0);
        expect(song.endsAt(SONG_MS)).toBe(7580 + SONG_MS);
    });

    it('starts when the fade already under way is over, if another is sent meanwhile', () => {
        const song = new ClientSong();
        song.sent(74, 0, 0);
        song.sent(700, 3_000, 0);
        expect(song.endsAt(SONG_MS)).toBe(7580 + SONG_MS);
    });

    it('starts over after a jingle, and when the volume is turned on again', () => {
        const song = new ClientSong();
        song.sent(74, 0, 0);
        song.jingleSent(JINGLE_MS, 20_000, 0);
        expect(song.endsAt(SONG_MS)).toBe(26_000 + SONG_MS);
        song.volumeChanged(0, VOLUME_OFF, 30_000);
        expect(song.endsAt(SONG_MS)).toBeNull();
        song.volumeChanged(VOLUME_OFF, 2, 40_000);
        expect(song.endsAt(SONG_MS)).toBe(40_000 + SONG_MS);
    });
});

describe('repeating songs', () => {
    let sent: number[];
    let player: Player;
    let music: PlayerMusic;

    beforeEach(() => {
        mockClock.tick = 0;
        mockClock.waiting = [];
        sent = [];
        player = {
            inWorld: true,
            position: {},
            savedMetadata: {},
            settings: { musicVolume: 0, musicPlayerMode: MusicPlayerMode.AUTO, musicPlayerLoopMode: MusicPlayerLoopMode.ON },
            outgoingPackets: { playSong: (id: number) => sent.push(id), playQuickSong: jest.fn() },
            showNowPlaying: jest.fn(),
            playSong: (id: number) => music.play(id),
        } as unknown as Player;
        music = new PlayerMusic(player);
    });

    it('repeats a song each time it ends, with LOOP on', async () => {
        music.play(LIGHTWALK.id);
        await advance(FIRST_PLAY_TICKS - 1);
        expect(sent).toEqual([74]);
        await advance(1);
        expect(sent).toEqual([74, STOP, 74]);
        await advance(SONG_MS / TICK_MS + 1);
        expect(sent).toEqual([74, STOP, 74, STOP, 74]);
    });

    it('plays it once with LOOP off, and repeats it if LOOP is turned on before it ends', async () => {
        player.settings.musicPlayerLoopMode = MusicPlayerLoopMode.OFF;
        music.play(LIGHTWALK.id);
        await advance(FIRST_PLAY_TICKS + 10);
        expect(sent).toEqual([74]);

        music.play(THEME.id);
        await advance(10);
        player.settings.musicPlayerLoopMode = MusicPlayerLoopMode.ON;
        await advance(FIRST_PLAY_TICKS - 10);
        expect(sent).toEqual([74, 700, STOP, 700]);
    });

    it('repeats only the song played last', async () => {
        music.play(LIGHTWALK.id);
        await advance(50);
        music.play(THEME.id);
        await advance(FIRST_PLAY_TICKS);
        expect(sent).toEqual([74, 700, STOP, 700]);
    });

    it('waits for the song to play out again after a jingle', async () => {
        music.play(LIGHTWALK.id);
        await advance(50);
        music.jingle(JINGLE.key);
        await advance((JINGLE_MS + SONG_MS) / TICK_MS - 1);
        expect(sent).toEqual([74]);
        await advance(1);
        expect(sent).toEqual([74, STOP, 74]);
    });

    it('sends nothing while the volume is off', async () => {
        music.play(LIGHTWALK.id);
        player.settings.musicVolume = VOLUME_OFF;
        music.volumeChanged(0);
        await advance(FIRST_PLAY_TICKS * 2);
        expect(sent).toEqual([74]);
    });

    it('repeats a held song with LOOP off, and stops when it is let go', async () => {
        player.settings.musicPlayerLoopMode = MusicPlayerLoopMode.OFF;
        const hold = music.hold(THEME.key)!;
        await advance(FIRST_PLAY_TICKS);
        expect(sent).toEqual([700, STOP, 700]);
        hold.release();
        await advance(FIRST_PLAY_TICKS * 2);
        expect(sent).toEqual([700, STOP, 700, 74]);
    });

    it('stops with the player gone', async () => {
        music.play(LIGHTWALK.id);
        (player as { inWorld: boolean }).inWorld = false;
        await advance(FIRST_PLAY_TICKS * 2);
        expect(sent).toEqual([74]);
        expect(mockClock.waiting).toEqual([]);
    });
});
