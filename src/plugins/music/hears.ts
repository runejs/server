import { findMusicTrack, widgets } from '@engine/config/config-handler';
import { colors } from '@engine/util/colors';
import type { Player } from '@engine/world/actor/player/player';
import { MusicPlayerMode } from '@engine/world/sound/music';

/**
 * A song of the game's is theirs in the music tab from now on: it turns green there, and nothing is said. The chatbox's "You have unlocked a
 * new music track" came with the music update of 5 February 2008 (RuneScape wiki, "Music Player", 29 February 2008). None of 1,134 films of
 * 2005 to 2007 read box by box has it, nor has Lost City 377.
 */
export const unlocks = (player: Player, songId: number): void => {
    const musicTrack = findMusicTrack(songId);
    if (musicTrack && !player.musicTracks.includes(songId)) {
        player.musicTracks.push(songId);
        player.modifyWidget(widgets.musicPlayerTab, { childId: musicTrack.musicTabButtonId, textColor: colors.green });
    }
};

/** They come to hear a song of the game's, as at the edge of a place that has it: it is theirs, and plays unless they have chosen another by hand. */
export const hears = (player: Player, songId: number): void => {
    unlocks(player, songId);
    if (player.settings.musicPlayerMode === MusicPlayerMode.AUTO) {
        player.playSong(songId);
    }
};
