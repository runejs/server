import { random } from '@engine/util/rng';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { hasLineOfWalk } from './line-of-sight';
import { canStandAt } from './standing';

/**
 * A random tile within `radius` of a centre that one can stand on and walk straight to the centre from: the game's
 * `map_findsquare` with a line of walk, which spreads those who teleport to one place. The centre itself when there is none.
 */
export const landingAround = (centre: Position, radius: number, instance: WorldInstance): Position => {
    const open: Position[] = [];
    for (let x = centre.x - radius; x <= centre.x + radius; x++) {
        for (let y = centre.y - radius; y <= centre.y + radius; y++) {
            const tile = new Position(x, y, centre.level);
            if (canStandAt(instance, tile) && hasLineOfWalk(tile, centre, instance)) {
                open.push(tile);
            }
        }
    }
    return open.length > 0 ? open[Math.floor(random() * open.length)] : centre.copy();
};
