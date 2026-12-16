import type { commandActionHandler } from '@engine/action/pipe/player-command.action';

const songAction: commandActionHandler = details => {
    const { player, args } = details;
    player.outgoingPackets.playSong(args.songId as number);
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
                    name: 'songId',
                    type: 'number',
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
