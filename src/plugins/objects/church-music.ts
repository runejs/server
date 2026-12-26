import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/** The 435's `church music 1` and `church music 2`, neither on the music tab. */
const PIECES = [39, 40];

/** One of the two, for the player alone, as Lost City 377 has an organ played (tut_organ.rs2, organs.rs2). */
export const playChurchMusic = (player: Player): void => {
    if (!player.music.held) {
        player.music.play(PIECES[randomBetween(0, PIECES.length - 1)]);
    }
};
