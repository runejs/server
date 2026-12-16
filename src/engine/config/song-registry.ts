import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { midiDurationMs } from '@engine/world/sound/midi';
import { logger } from '@runejs/common';
import { z } from 'zod';

/**
 * Every song and jingle the server can name, by key.
 *
 * The client plays music by cache id: songs from archive 6, jingles from archive 11, each a standard MIDI file. The
 * game's own songs are keyed `rs:<name>` from the music regions (`rs:lightwalk` is song 74), its jingles, which the
 * cache leaves unnamed, `rs:jingle_<id>`. Songs added to the cache (`data/music/songs.json`, the .mid files beside it)
 * are keyed `<namespace>:<slug>` like live items, and carry the ids the cache build puts them at.
 */

export const SONG_ARCHIVE = 6;
export const JINGLE_ARCHIVE = 11;

export type SongArchive = 'song' | 'jingle';

export interface Song {
    key: string;
    id: number;
    name: string;
    archive: SongArchive;
    /** The MIDI file of a song added to the cache, relative to data/music. */
    file?: string;
}

/**
 * A mod's namespace, as items have them (rune-js-cache-data's isModNamespace): lower case letters and digits, with _ or
 * - inside but never at either end, and none of the game's or the harness's own.
 */
const NAMESPACE = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/;
const RESERVED_NAMESPACES = ['rs', 'dq', 'item', 'npc', 'object', 'ground', 'widget', 'player'];
const SLUG = /^[a-z0-9_]+$/;

/** Whether a key can name a song or jingle: the game's own (rs:<name>, rs:jingle_<id>), or a mod's. */
export const isSongKey = (key: string): boolean => {
    const at = key.indexOf(':');
    const namespace = key.slice(0, at);
    const slug = key.slice(at + 1);
    if (at <= 0 || !SLUG.test(slug)) {
        return false;
    }
    return namespace === 'rs' || (NAMESPACE.test(namespace) && !RESERVED_NAMESPACES.includes(namespace));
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

/** `rs:` plus the song's name in lower case, its words joined by underscores: "Ice Melody" is rs:ice_melody. */
export const gameSongKey = (name: string): string =>
    `rs:${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')}`;

export class SongRegistry {
    private readonly byKey = new Map<string, Song>();
    private readonly lengths = new Map<string, number>();

    public constructor(
        gameSongs: Array<{ songId: number; songName: string }>,
        added: AddedSong[],
        private readonly musicDir: string,
        private readonly cacheDir: string,
    ) {
        for (const song of gameSongs) {
            const key = gameSongKey(song.songName);
            if (!this.byKey.has(key)) {
                this.byKey.set(key, { key, id: song.songId, name: song.songName, archive: 'song' });
            }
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

    /** A song or jingle by key; the game's jingles as rs:jingle_<id>. */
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

    /** The songs added to the cache, for the cache build. */
    public added(): Song[] {
        return [...this.byKey.values()].filter(song => song.file !== undefined);
    }

    /** The MIDI bytes of a song or jingle: an added song's file, or the game's own from the cache. */
    public midi(song: Song): Buffer | null {
        if (song.file) {
            return readFileSync(join(this.musicDir, song.file));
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
            const length = midiDurationMs(midi);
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
