import { darken, lighten } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { onObstacle, tick } from '@plugins/skills/agility/obstacles';

const THERE_IN_TICKS = 3;

/**
 * Takes a player somewhere behind the dark, as a guide does: the line with nothing to click and the dark in one tick, there three ticks on, and
 * the light a tick later, with which this settles for the next line (OSRS recording 312, t2723 to t2727). Says whether they are still in the world.
 */
export const goesInTheDark = async (player: Player, to: Position, says: string): Promise<boolean> => {
    await onObstacle(player, async () => {
        await dialogue([player], [text => says], { held: true });
        void darken(player);
        await activeWorld.ticks(THERE_IN_TICKS);
        player.teleport(to.copy());
        await tick();
    });
    if (!activeWorld.playerOnline(player)) {
        return false;
    }
    void lighten(player);
    return true;
};
