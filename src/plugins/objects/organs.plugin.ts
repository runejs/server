import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';

/**
 * Church organs, played for one of two pieces that only the player hears (Lost City 377's tut_organ.rs2 and organs.rs2).
 * Tutorial Island's is up the chapel's stairs: "There is an organ upstairs which can be played" (RuneScape Wiki, 18 Nov
 * 2006). The pieces are the 435's `church music 1` and `church music 2`, neither on the music tab.
 */
const CHURCH_ORGAN = 'rs:object/416';
/** The one in Paterdomus, which also blanks the song's name on the music tab. */
const PATERDOMUS_ORGAN = 'rs:object/3500';
const PIECES = [39, 40];

const play: objectInteractionActionHandler = ({ player }) => {
    if (!player.music.held) {
        player.outgoingPackets.playSong(PIECES[randomBetween(0, PIECES.length - 1)]);
    }
};

export default {
    pluginId: 'rs:organs',
    hooks: [
        { type: 'object_interaction', objectIds: CHURCH_ORGAN, options: 'play', walkTo: true, handler: play },
        {
            type: 'object_interaction',
            objectIds: PATERDOMUS_ORGAN,
            options: 'play',
            walkTo: true,
            handler: details => {
                play(details);
                details.player.showNowPlaying('');
            },
        },
    ],
} as ContentPlugin;
