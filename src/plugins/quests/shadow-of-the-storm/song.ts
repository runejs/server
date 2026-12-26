import type { Player } from '@engine/world/actor/player/player';
import type { MusicHold } from '@engine/world/sound/player-music';
import { Stage, isBetween } from './stages';

/**
 * Incantation plays wherever the player is from the moment Denath calls them together until the demon comes, and Grip of The Talon while he
 * lives (572 t1103, t1363 and t1419): in the room, below, and up in Uzer, where the places have songs of their own.
 */
const INCANTATION = 'rs:song_519';
const GRIP_OF_THE_TALON = 'rs:song_520';

const holds = new WeakMap<Player, MusicHold>();

const plays = (player: Player, song: string): void => {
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

/** The song that goes with how far the player is; asked at every change, and as they log in. */
export const songOfTheStorm = (player: Player): void => {
    if (isBetween(player, Stage.firstRitual, Stage.eightAgain)) {
        plays(player, INCANTATION);
    } else if (isBetween(player, Stage.demonHere, Stage.demonHere)) {
        plays(player, GRIP_OF_THE_TALON);
    } else {
        holds.get(player)?.release();
        holds.delete(player);
    }
};
