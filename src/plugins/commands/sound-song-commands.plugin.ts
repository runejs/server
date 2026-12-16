import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import { findSong } from '@engine/config/config-handler';
import { gameSongKey } from '@engine/config/song-registry';

/**
 * ::song 74, ::song lightwalk, ::song al_kharid or ::song promises:mars_bringer_of_war. A number is played as given; a
 * name is the game's own song (rs:<name>, words joined by underscores), a key with a namespace any song the server
 * knows, added ones included. A jingle's key plays as a jingle.
 */
const songAction: commandActionHandler = details => {
    const { player, args } = details;
    const wanted = String(args.song).trim();
    if (/^\d+$/.test(wanted)) {
        player.outgoingPackets.playSong(Number(wanted));
        return;
    }
    const key = wanted.includes(':') ? wanted : gameSongKey(wanted);
    const song = findSong(key);
    if (!song) {
        player.sendMessage(`No song ${key}.`);
        return;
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
    player.playSound(args.soundId as number, args.volume as number);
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
                    name: 'volume',
                    type: 'number',
                    defaultValue: 10,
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
