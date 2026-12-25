import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';

const isStillThere = (player: Player, { x, y, level }: Position): boolean => {
    const { position } = player;
    return player.inWorld && !isDying(player) && position.x === x && position.y === y && position.level === level;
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

/**
 * {@link waitsThere} for what ends a quest: goes on just ahead of the tick a `p_delay(n)` would go on in, so that the scroll opens in that
 * tick with all that is said and given there. Asked for in the player's own turn, a scroll opens a tick later (Player.showWhenFree).
 */
export const waitsThereToTheEnd = async (player: Player, n: number): Promise<boolean> => {
    const at = player.position.copy();
    void player.delayManager.scriptDelay(n);
    await activeWorld.ticks(n + 1);
    return isStillThere(player, at);
};
