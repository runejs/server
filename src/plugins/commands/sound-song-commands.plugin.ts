import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import { allSongs, findSong } from '@engine/config/config-handler';
import { type Song, lookupSongName } from '@engine/config/song-registry';

/** How many songs a name that could mean several lists. */
const MAX_CANDIDATES = 8;

/**
 * ::song 74, ::song lightwalk, ::song mars or ::song promises:mars_bringer_of_war. A number is played as given; a key
 * with a namespace is that song; a bare name is the game's own song of that name, else the one song in any namespace
 * it names or begins (lookupSongName). A name that could mean several lists them rather than guessing. A jingle plays
 * as a jingle.
 */
const songAction: commandActionHandler = details => {
    const { player, args } = details;
    const wanted = String(args.song).trim();
    if (/^\d+$/.test(wanted)) {
        player.outgoingPackets.playSong(Number(wanted));
        return;
    }
    let song: Song | null;
    if (wanted.includes(':')) {
        song = findSong(wanted);
        if (!song) {
            player.sendMessage(`No song ${wanted}.`);
            return;
        }
    } else {
        const found = lookupSongName(wanted, findSong, allSongs());
        if ('candidates' in found) {
            const { candidates } = found;
            if (candidates.length === 0) {
                player.sendMessage(`No song matches ${wanted}.`);
                return;
            }
            const listed = candidates.slice(0, MAX_CANDIDATES).map(candidate => `${candidate.name} (${candidate.key})`);
            const more = candidates.length > MAX_CANDIDATES ? `, and ${candidates.length - MAX_CANDIDATES} more` : '';
            player.sendMessage(`${wanted} could be: ${listed.join(', ')}${more}.`);
            return;
        }
        song = found.song;
    }
    if (song.archive === 'jingle') {
        player.music.jingle(song.key);
        return;
    }
    player.outgoingPackets.playSong(song.id);
    player.sendMessage(`Playing ${song.name} (${song.key}, song ${song.id}).`);
};

const soundAction: commandActionHandler = details => {
    const { player, args } = details;
    // `::sound <id> [plays]`: how many times it plays back to back, once by default
    player.playSound(args.soundId as number, args.plays as number);
};

// A jingle from the jingle archive, for as long as it lasts; the music comes back after it
const quickSongAction: commandActionHandler = details => {
    const { player, args } = details;
    if (!player.music.jingle(`rs:jingle_${args.jingleId as number}`)) {
        player.sendMessage(`No jingle ${args.jingleId}.`);
    }
};

export default {
    pluginId: 'rs:sound_commands',
    hooks: [
        {
            type: 'player_command',
            commands: 'song',
            args: [
                {
                    name: 'song',
                    type: 'either',
                },
            ],
            handler: songAction,
        },
        {
            type: 'player_command',
            commands: ['sound', 'so'],
            args: [
                {
                    name: 'soundId',
                    type: 'number',
                },
                {
                    name: 'plays',
                    type: 'number',
                    defaultValue: 1,
                },
            ],
            handler: soundAction,
        },
        {
            type: 'player_command',
            commands: 'quicksong',
            args: [
                {
                    name: 'jingleId',
                    type: 'number',
                },
            ],
            handler: quickSongAction,
        },
    ],
};
