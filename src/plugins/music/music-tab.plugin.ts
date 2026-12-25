import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { findMusicTrackByButtonId, findSongIdAt, widgets } from '@engine/config/config-handler';
import { widgetScripts } from '@engine/world/config/widget';
import { MusicPlayerLoopMode, MusicPlayerMode, MusicTabButtonIds } from '@engine/world/sound/music';
import { logger } from '@runejs/common';

export const handler: buttonActionHandler = details => {
    const { player, buttonId } = details;

    if (buttonId === MusicTabButtonIds.AUTO_BUTTON_ID) {
        player.settings.musicPlayerMode = MusicPlayerMode.AUTO;
        const songIdHere = findSongIdAt(player.position);

        if (songIdHere === null) {
            logger.warn(`No song found for ${player.position}`);
            return;
        }

        if (player.savedMetadata['currentSongIdPlaying'] !== songIdHere) {
            player.playSong(songIdHere);
        }
    } else if (buttonId === MusicTabButtonIds.MANUAL_BUTTON_ID) {
        player.settings.musicPlayerMode = MusicPlayerMode.MANUAL;
    } else if (buttonId === MusicTabButtonIds.LOOP_BUTTON_ID) {
        player.settings.musicPlayerLoopMode ^= 1;
        // Both lines on a film of 18 September 2006 (Mo6AcO4rg4A, 1:10)
        player.sendMessage(`Music looping now ${player.settings.musicPlayerLoopMode === MusicPlayerLoopMode.ON ? 'enabled' : 'disabled'}.`);
    }

    const musicTrack = findMusicTrackByButtonId(buttonId);
    if (musicTrack === null) {
        return;
    } else if (player.musicTracks.includes(musicTrack.songId)) {
        player.playSong(musicTrack.songId);
        player.settings.musicPlayerMode = MusicPlayerMode.MANUAL;
        player.outgoingPackets.updateClientConfig(widgetScripts.musicPlayerAutoManual, 0);
    } else {
        // Lost City 377's words, and 289's
        player.sendMessage('You have not unlocked this piece of music yet!');
    }
};

export default {
    pluginId: 'rs:music_tab',
    hooks: [{ type: 'button', widgetId: widgets.musicPlayerTab, handler }],
};
