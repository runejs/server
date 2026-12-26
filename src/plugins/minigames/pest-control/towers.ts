import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { Position } from '@engine/world/position';
import { towers } from './data';

const CLIMB = 828;
const CLIMB_TICKS = 1;

/**
 * Up a tower and down it: the platform is raised ground on the level of the island, its rim open by one tile, and the ladder stands before that.
 *
 * UNVERIFIED (PC-23): the reach and the tick, a common ladder's. A recording of somebody climbing one would settle them.
 */
export const climbTower: objectInteractionActionHandler = async ({ player, position: at }) => {
    const tower = towers.find(({ ladder: [x, y] }) => x === at.x && y === at.y);
    if (!tower) {
        return;
    }
    const top = new Position(tower.top[0], tower.top[1]);
    const goesTo = player.position.equals(top) ? new Position(tower.foot[0], tower.foot[1]) : top;
    player.playAnimation(CLIMB);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(goesTo);
};
