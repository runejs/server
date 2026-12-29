import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { SongRegistry, SongsFileSchema, gameSongKey, isSongKey, lookupSongName } from './song-registry';

const gameSongs = [
    { songId: 74, songName: 'Lightwalk' },
    { songId: 87, songName: 'Ice Melody' },
    { songId: 73, songName: "All's Fairy In Love'N'War" },
];

describe('the song registry', () => {
    it("keys the game's songs by name", () => {
        expect(gameSongKey('Ice Melody')).toBe('rs:ice_melody');
        expect(gameSongKey("All's Fairy In Love'N'War")).toBe('rs:all_s_fairy_in_love_n_war');
        const registry = new SongRegistry(gameSongs, [], 'music', 'cache');
        expect(registry.find('rs:lightwalk')).toEqual({ key: 'rs:lightwalk', id: 74, name: 'Lightwalk', archive: 'song' });
        expect(registry.songById(87)?.key).toBe('rs:ice_melody');
        expect(registry.find('rs:nothing')).toBeNull();
    });

    it("names the game's jingles by id", () => {
        const registry = new SongRegistry(gameSongs, [], 'music', 'cache');
        expect(registry.find('rs:jingle_12')).toMatchObject({ id: 12, archive: 'jingle' });
        // A song no region names, by its id; one a region names, the same song under either key
        expect(registry.find('rs:song_196')).toMatchObject({ id: 196, archive: 'song' });
        expect(registry.find('rs:song_74')).toEqual(registry.find('rs:lightwalk'));
    });

    it('takes added songs by key and refuses clashes', () => {
        const added = { key: 'promises:theme', name: 'Theme', archive: 'song' as const, id: 700, file: 'promises/theme.mid' };
        const registry = new SongRegistry(gameSongs, [added], 'music', 'cache');
        expect(registry.find('promises:theme')).toMatchObject({ id: 700, archive: 'song' });
        expect(registry.added().map(song => song.key)).toEqual(['promises:theme']);
        expect(() => new SongRegistry(gameSongs, [added, { ...added, key: 'promises:other' }], 'music', 'cache')).toThrow(/700/);
        expect(() => new SongRegistry(gameSongs, [{ ...added, key: 'rs:theme' }], 'music', 'cache')).toThrow(/rs:/);
        expect(() => new SongRegistry(gameSongs, [{ ...added, id: 74 }], 'music', 'cache')).toThrow(/rs:lightwalk/);
        // The same id in the other archive is another file
        expect(() => new SongRegistry(gameSongs, [{ ...added, archive: 'jingle', id: 74 }], 'music', 'cache')).not.toThrow();
    });

    it('checks the songs file', () => {
        expect(
            SongsFileSchema.safeParse({ songs: [{ key: 'Bad Key', name: 'x', archive: 'song', id: 700, file: 'a/b.mid' }] }).success,
        ).toBe(false);
    });

    const cacheDir = resolve('cache');
    const withCache = existsSync(join(cacheDir, 'main_file_cache.dat2')) ? it : it.skip;

    withCache("reads a jingle's length from the cache", () => {
        const registry = new SongRegistry(gameSongs, [], 'music', cacheDir);
        // As the recordings have them sent: up to the last note, not to where the file ends (228363 and 9600)
        const lasts = (id: number): number | null => registry.lengthMs({ ...registry.find('rs:jingle_12')!, key: `rs:jingle_${id}`, id });
        expect([lasts(71), lasts(152)]).toEqual([6077, 6325]);
        expect(registry.lengthMs(registry.find('rs:jingle_12')!)).toBe(6278);
        // A song's is its whole file
        expect(registry.lengthMs(registry.find('rs:lightwalk')!)).toBe(184909);
    });
});

describe('song keys', () => {
    it("take the game's and a mod's namespaces, and refuse reserved or malformed ones", () => {
        for (const key of ['rs:lightwalk', 'rs:jingle_12', 'promises:mars_bringer_of_war', 'my-mod:theme', 'a1:b2']) {
            expect([key, isSongKey(key)]).toEqual([key, true]);
        }
        for (const key of [
            'dq:theme',
            'item:theme',
            'npc:theme',
            'player:theme',
            'mod-:theme',
            '-mod:theme',
            'Mod:theme',
            'mod:Theme',
            ':theme',
            'theme',
        ]) {
            expect([key, isSongKey(key)]).toEqual([key, false]);
        }
    });

    it('refuse rs: for a song added to the cache', () => {
        const added = { key: 'rs:theme', name: 'Theme', archive: 'song', id: 700, file: 'promises/theme.mid' };
        expect(SongsFileSchema.safeParse({ songs: [added] }).success).toBe(false);
        expect(SongsFileSchema.safeParse({ songs: [{ ...added, key: 'promises:theme' }] }).success).toBe(true);
    });
});

describe('songs by a bare name', () => {
    const registry = new SongRegistry(
        gameSongs,
        [
            { key: 'promises:mars_bringer_of_war', name: 'Bringer of War', archive: 'song', id: 700, file: 'promises/m.mid' },
            { key: 'promises:lightwalk_remix', name: 'Lightwalk Remix', archive: 'song', id: 701, file: 'promises/l.mid' },
        ],
        'music',
        'cache',
    );
    const lookup = (name: string) => lookupSongName(name, key => registry.find(key), registry.songs());

    it('lists every song the registry knows by key', () => {
        expect(registry.songs().map(song => song.key)).toEqual(
            expect.arrayContaining(['rs:lightwalk', 'rs:ice_melody', 'promises:mars_bringer_of_war']),
        );
    });

    it("finds the game's own first, then a unique local part, then a unique start", () => {
        expect(lookup('Lightwalk')).toEqual({ song: registry.find('rs:lightwalk') });
        expect(lookup('jingle 12')).toEqual({ song: registry.find('rs:jingle_12') });
        expect(lookup('mars_bringer_of_war')).toEqual({ song: registry.find('promises:mars_bringer_of_war') });
        expect(lookup('mars')).toEqual({ song: registry.find('promises:mars_bringer_of_war') });
        expect(lookup('ice')).toEqual({ song: registry.find('rs:ice_melody') });
    });

    it('returns every song a name could mean, or none', () => {
        expect(lookup('light')).toEqual({ candidates: [registry.find('rs:lightwalk'), registry.find('promises:lightwalk_remix')] });
        expect(lookup('nothing')).toEqual({ candidates: [] });
        expect(lookup('  ')).toEqual({ candidates: [] });
    });
});
