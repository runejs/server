import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { isTeleporting } from '@plugins/combat/core/departure';

/** Whether a player is alive, in the world and still on this tile, and not on their way out by a teleport, which is another script's. */
export const isStillThere = (player: Player, { x, y, level }: Position): boolean => {
    const { position } = player;
    return player.inWorld && !isDying(player) && !isTeleporting(player) && position.x === x && position.y === y && position.level === level;
};

/**
 * Holds the player where they stand for a script's `p_delay(n)`, and says whether the script may go on: not once they have left the
 * world, died, or been taken elsewhere meanwhile. A death holds its player too, so without this a script would carry on where they
 * come back to life.
 */
export const waitsThere = async (player: Player, n: number): Promise<boolean> => {
    const at = player.position.copy();
    try {
        await player.delayManager.scriptDelay(n);
    } catch {
        return false;
    }
    return isStillThere(player, at);
};

/** One who has taken a step or two is still spoken with; one taken elsewhere is not. */
const STILL_BESIDE = 2;
/**
 * The same for somebody who speaks with the player after it: Lost City's `p_delay` does not ask where they stand, and one who has taken a step
 * would else be left without a word. Not once they have left the world, died, or been taken out of hearing.
 */
export const waitsBeside = async (player: Player, n: number): Promise<boolean> => {
    const at = player.position.copy();
    try {
        await player.delayManager.scriptDelay(n);
    } catch {
        return false;
    }
    const { position } = player;
    return player.inWorld && !isDying(player) && position.level === at.level && position.withinInteractionDistance(at, STILL_BESIDE);
};
