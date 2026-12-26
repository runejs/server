import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { playChurchMusic } from './church-music';

/**
 * Church organs, played for one of two pieces that only the player hears (church-music.ts).
 * Tutorial Island's is up the chapel's stairs: "There is an organ upstairs which can be played" (RuneScape Wiki, 18 Nov
 * 2006).
 */
const CHURCH_ORGAN = 'rs:object/416';
/** The one in Paterdomus, which also blanks the song's name on the music tab. */
const PATERDOMUS_ORGAN = 'rs:object/3500';

export default {
    pluginId: 'rs:organs',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: CHURCH_ORGAN,
            options: 'play',
            walkTo: true,
            handler: ({ player }) => playChurchMusic(player),
        },
        {
            type: 'object_interaction',
            objectIds: PATERDOMUS_ORGAN,
            options: 'play',
            walkTo: true,
            handler: ({ player }) => {
                playChurchMusic(player);
                player.showNowPlaying('');
            },
        },
    ],
} as ContentPlugin;
