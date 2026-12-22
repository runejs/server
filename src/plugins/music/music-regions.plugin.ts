import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { regionChangeActionHandler } from '@engine/action/pipe/region-change.action';
import { findMusicTrack, findSongIdAt, musicPlaces, widgets } from '@engine/config/config-handler';
import { colors } from '@engine/util/colors';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { MusicPlayerMode } from '@engine/world/sound/music';

/**
 * The new song's name in the unlock message, with no full stop after it: 1,250 of the 1,376 in OSRS's recordings (research
 * NS-22; the rest are e00a19).
 */
// UNVERIFIED (NS-22): no source of 2006 shows the colour; fan guides of 2008 quote the words with none. A screenshot of
// 2006 would settle it.
const NEW_SONG_COLOUR = 'ff3045';

// The song of the place each player is in, as last played or unlocked: a step plays a song only when this changes
const placeSongs = new WeakMap<Player, number | null>();

/**
 * The player is on a tile: when its song is not the one of the place they were in, unlock it (a song of the music
 * tab) and, in auto mode, play it. A tile with no song leaves the last song playing.
 */
const arrive = (player: Player, position: Position): void => {
    const songId = findSongIdAt(position);
    if (placeSongs.has(player) && placeSongs.get(player) === songId) {
        return;
    }
    placeSongs.set(player, songId);
    if (songId === null) {
        return;
    }

    const musicTrack = findMusicTrack(songId);
    if (musicTrack && !player.musicTracks.includes(songId)) {
        player.musicTracks.push(songId);
        player.sendMessage(`You have unlocked a new music track: <col=${NEW_SONG_COLOUR}>${musicTrack.songName}</col>`);
        player.modifyWidget(widgets.musicPlayerTab, { childId: musicTrack.musicTabButtonId, textColor: colors.green });
    }
    if (player.settings.musicPlayerMode === MusicPlayerMode.AUTO) {
        player.playSong(songId);
    }
};

const regionChangedHandler: regionChangeActionHandler = ({ player, currentPosition }) => arrive(player, currentPosition);

// A step across the edge of a music area or onto a floor with its own song: the song changes only if the place's does
const edgeCrossedHandler: areaEnterActionHandler & areaLeaveActionHandler = ({ player, to }) => arrive(player, to);

const playerInitHandler: playerInitActionHandler = ({ player }): void => {
    placeSongs.delete(player);
    arrive(player, player.position);
};

const edges = musicPlaces.edges();

export default {
    pluginId: 'rs:music_regions',
    hooks: [
        {
            type: 'region_change',
            regionType: 'region',
            handler: regionChangedHandler,
        },
        {
            type: 'player_init',
            handler: playerInitHandler,
        },
        ...(edges.length
            ? [
                  { type: 'area_enter', areas: edges, handler: edgeCrossedHandler },
                  { type: 'area_leave', areas: edges, handler: edgeCrossedHandler },
              ]
            : []),
    ],
};
