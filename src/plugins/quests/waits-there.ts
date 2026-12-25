import type { Player } from '@engine/world/actor/player/player';
import { isDying } from '@plugins/combat/core/combat-state';

/**
 * Holds the player where they stand for a script's `p_delay(n)`, and says whether the script may go on: not once they have left the
 * world, died, or been taken elsewhere meanwhile. A death holds its player too, so without this a script would carry on where they
 * come back to life.
 */
export const waitsThere = async (player: Player, n: number): Promise<boolean> => {
    const { x, y, level } = player.position;
    try {
        await player.delayManager.scriptDelay(n);
    } catch {
        return false;
    }
    const { position } = player;
    return player.inWorld && !isDying(player) && position.x === x && position.y === y && position.level === level;
};
