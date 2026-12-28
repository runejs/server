import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { isModNamespace } from '@engine/config/item-additions';
import { jingleDurationMs, midiDurationMs } from '@engine/world/sound/midi';
import { logger } from '@runejs/common';
import { z } from 'zod';

/**
 * Every song and jingle the server can name, by key.
 *
 * The client plays music by cache id: songs from archive 6, jingles from archive 11, each a standard MIDI file. The
 * game's own songs are keyed `rs:<name>` from the music regions (`rs:lightwalk` is song 74), its jingles, which the
 * cache leaves unnamed, `rs:jingle_<id>`, and those named in data/config/music/jingles.json by that name as well
 * (`rs:advance_attack` is jingle 29). A game song no music region names (it plays only in a cutscene) is `rs:song_<id>`.
 * Songs added to the cache are keyed `<namespace>:<slug>` like live items and
 * carry the ids the cache build puts them at: a mod's (its cache/music, numbered by the songs' and jingles' registries,
 * docs/MODS.md#music), or one listed in `data/music/songs.json` with its .mid beside it and its id written out.
 */

export const SONG_ARCHIVE = 6;
export const JINGLE_ARCHIVE = 11;

export type SongArchive = 'song' | 'jingle';

export interface Song {
    key: string;
    id: number;
    name: string;
    archive: SongArchive;
    /** The MIDI file of a song added to the cache: relative to data/music, or a mod's, absolute. */
    file?: string;
}

const SLUG = /^[a-z0-9_]+$/;

/** Whether a key can name a song or jingle: the game's own (rs:<name>, rs:jingle_<id>), or a mod's. */
export const isSongKey = (key: string): boolean => {
    const at = key.indexOf(':');
    const namespace = key.slice(0, at);
    const slug = key.slice(at + 1);
    if (at <= 0 || !SLUG.test(slug)) {
        return false;
    }
    // The game's own, or a mod's namespace as items have them
    return namespace === 'rs' || isModNamespace(namespace);
};

/** A song or jingle named in data: rs:lightwalk, rs:jingle_12, promises:mars_bringer_of_war. */
export const SongKeySchema = z.string().refine(isSongKey, 'a song key such as rs:lightwalk or promises:my_song');

export const AddedSongSchema = z.object({
    // Added songs are a mod's; rs: keys are the game's own
    key: SongKeySchema.refine(key => !key.startsWith('rs:'), "an added song's key is a mod's, not rs:"),
    name: z.string().min(1).max(40),
    archive: z.enum(['song', 'jingle']),
    // New songs sit above the cache's own (archive 6 ends at 646, archive 11 at 233)
    id: z.int().min(0).max(0xffff),
    file: z.string().regex(/^[a-z0-9_-]+\/[a-z0-9_]+\.mid$/),
});

export const SongsFileSchema = z.object({ songs: z.array(AddedSongSchema) });

export type AddedSong = z.infer<typeof AddedSongSchema>;

/** A name in lower case, its words joined by underscores: "Ice Melody" is ice_melody. */
export const songSlug = (name: string): string =>
    name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

/** `rs:` plus the song's name as a slug: "Ice Melody" is rs:ice_melody. */
export const gameSongKey = (name: string): string => `rs:${songSlug(name)}`;

/** What a bare name finds: one song, or the songs it could mean (none when nothing matches). */
export type SongLookup = { song: Song } | { candidates: Song[] };

/**
 * A song by a bare name, as a player types it (::song mars), in this order:
 * - the game's own song of that name (rs:<name>, its jingles as rs:jingle_<id> included);
 * - else the one song, in any namespace, whose key's local part is the name (mars_bringer_of_war);
 * - else the one song whose local part starts with it (mars finds promises:mars_bringer_of_war). A game song's local
 *   part is its name as a slug, so a game song's name is matched by its start too.
 * Several at either step are returned as candidates, never guessed between.
 */
export const lookupSongName = (name: string, find: (key: string) => Song | null, songs: Song[]): SongLookup => {
    const wanted = songSlug(name);
    const game = wanted ? find(`rs:${wanted}`) : null;
    if (game) {
        return { song: game };
    }
    const local = (song: Song) => song.key.slice(song.key.indexOf(':') + 1);
    for (const matches of [(song: Song) => local(song) === wanted, (song: Song) => local(song).startsWith(wanted)]) {
        const found = wanted ? songs.filter(matches) : [];
        if (found.length === 1) {
            return { song: found[0] };
        }
        if (found.length > 1) {
            return { candidates: found };
        }
    }
    return { candidates: [] };
};

export class SongRegistry {
    private readonly byKey = new Map<string, Song>();
    private readonly lengths = new Map<string, number>();

    public constructor(
        gameSongs: Array<{ songId: number; songName: string }>,
        added: Array<Omit<AddedSong, 'file'> & { file: string }>,
        private readonly musicDir: string,
        private readonly cacheDir: string,
        gameJingles: Array<{ id: number; name: string }> = [],
    ) {
        for (const song of gameSongs) {
            const key = gameSongKey(song.songName);
            if (!this.byKey.has(key)) {
                this.byKey.set(key, { key, id: song.songId, name: song.songName, archive: 'song' });
            }
        }
        for (const jingle of gameJingles) {
            const key = `rs:${jingle.name}`;
            if (this.byKey.has(key)) {
                throw new Error(
                    `jingle ${jingle.id} is named ${key}, which ${this.byKey.get(key)!.archive} ${this.byKey.get(key)!.id} already is`,
                );
            }
            this.byKey.set(key, { key, id: jingle.id, name: jingle.name, archive: 'jingle' });
        }
        for (const song of added) {
            if (song.key.startsWith('rs:')) {
                throw new Error(`${song.key}: rs: keys are the game's own songs`);
            }
            if (this.byKey.has(song.key)) {
                throw new Error(`${song.key} is defined twice`);
            }
            const clash = [...this.byKey.values()].find(other => other.archive === song.archive && other.id === song.id);
            if (clash) {
                throw new Error(`${song.key} has ${song.archive} id ${song.id}, which ${clash.key} already has`);
            }
            this.byKey.set(song.key, { ...song });
        }
    }

    /** A song or jingle by key; the game's jingles as rs:jingle_<id> too. */
    public find(key: string): Song | null {
        const known = this.byKey.get(key);
        if (known) {
            return known;
        }
        const jingle = /^rs:jingle_(\d+)$/.exec(key);
        if (jingle) {
            const id = Number(jingle[1]);
            return { key, id, name: `Jingle ${id}`, archive: 'jingle' };
        }
        // A game song no music region names, which only a cutscene plays (196, Wally the Hero), by its id
        const song = /^rs:song_(\d+)$/.exec(key);
        if (song) {
            const id = Number(song[1]);
            return this.songById(id) ?? { key, id, name: `Song ${id}`, archive: 'song' };
        }
        return null;
    }

    /** The song played by this id in the song archive, if the server knows it. */
    public songById(id: number): Song | null {
        for (const song of this.byKey.values()) {
            if (song.archive === 'song' && song.id === id) {
                return song;
            }
        }
        return null;
    }

    /** Every song and jingle the server knows by key, the game's and those added (the game's unnamed jingles not listed). */
    public songs(): Song[] {
        return [...this.byKey.values()];
    }

    /** The songs added to the cache, for the cache build. */
    public added(): Song[] {
        return [...this.byKey.values()].filter(song => song.file !== undefined);
    }

    /** The MIDI bytes of a song or jingle: an added song's file, or the game's own from the cache. */
    public midi(song: Song): Buffer | null {
        if (song.file) {
            // An added song's file is relative to data/music; a mod's is absolute
            return readFileSync(resolve(this.musicDir, song.file));
        }
        const files = Js5Store.open(this.cacheDir).groupFiles(song.archive === 'song' ? SONG_ARCHIVE : JINGLE_ARCHIVE, song.id);
        return files.get(0) ?? null;
    }

    /** How long a song or jingle plays, in milliseconds, read from its MIDI file once. */
    public lengthMs(song: Song): number | null {
        const cached = this.lengths.get(song.key);
        if (cached !== undefined) {
            return cached;
        }
        try {
            const midi = this.midi(song);
            if (!midi) {
                return null;
            }
            const length = song.archive === 'jingle' ? jingleDurationMs(midi) : midiDurationMs(midi);
            this.lengths.set(song.key, length);
            return length;
        } catch (error) {
            logger.warn(`[music] ${song.key} has no readable MIDI: ${(error as Error).message}`);
            return null;
        }
    }
}

/** Reads data/music/songs.json, when there is one. */
export const loadAddedSongs = (musicDir: string): AddedSong[] => {
    const path = join(musicDir, 'songs.json');
    if (!existsSync(path)) {
        return [];
    }
    return SongsFileSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).songs;
};
