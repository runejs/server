import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * How far off somebody may stand who is clicked on: as far as the client draws them, 15 tiles each way, and one more for whoever has taken a
 * step while the click was on its way. Each way, not as the crow flies: one in the corner of the view stands 21 tiles off by that measure, and
 * is clicked like any other (Lost City's engine asks only whether the client has them: OpNpcHandler, OpPlayerHandler).
 */
const SEEN_WITHIN = 16;

export const isOutOfSight = (player: Player, position: Position): boolean =>
    !position.withinInteractionDistance(player.position, SEEN_WITHIN);
