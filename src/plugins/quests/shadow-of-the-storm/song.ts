import type { Player } from '@engine/world/actor/player/player';
import { MusicPlayerMode } from '@engine/world/sound/music';
import type { MusicHold } from '@engine/world/sound/player-music';
import { unlocks } from '@plugins/music/hears';
import { Stage, isBetween, stageOf } from './stages';

/**
 * Incantation plays wherever the player is from the moment Denath calls them together until the demon comes, and Grip of The Talon while he
 * lives (572 t1103, t1363 and t1419): in the room, below, and up in Uzer, where the places have songs of their own. No place has these two, so
 * it is here that they come into the music tab.
 *
 * UNVERIFIED (MT-83): that whoever has chosen a song by hand keeps hearing that one, as at any place's edge: whoever is recorded let the
 * game choose. A recording or a film of the ritual with the music tab on manual would settle it.
 */
const INCANTATION = 519;
const GRIP_OF_THE_TALON = 520;

const holds = new WeakMap<Player, MusicHold>();

const ends = (player: Player): void => {
    holds.get(player)?.release();
    holds.delete(player);
};

const plays = (player: Player, songId: number): void => {
    if (player.settings.musicPlayerMode !== MusicPlayerMode.AUTO) {
        ends(player);
        return;
    }
    const song = `rs:song_${songId}`;
    const hold = holds.get(player);
    if (hold) {
        hold.change(song);
        return;
    }
    const taken = player.music.hold(song);
    if (taken) {
        holds.set(player, taken);
    }
};

/** The song that goes with how far the player is; asked at every change, and as they log in: so whoever is past the two has them as well. */
export const songOfTheStorm = (player: Player): void => {
    if (stageOf(player) >= Stage.firstRitual) {
        unlocks(player, INCANTATION);
    }
    if (stageOf(player) >= Stage.demonHere) {
        unlocks(player, GRIP_OF_THE_TALON);
    }
    if (isBetween(player, Stage.firstRitual, Stage.eightAgain)) {
        plays(player, INCANTATION);
    } else if (isBetween(player, Stage.demonHere, Stage.demonHere)) {
        plays(player, GRIP_OF_THE_TALON);
    } else {
        ends(player);
    }
};
