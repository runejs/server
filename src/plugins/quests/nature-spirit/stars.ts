import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { projectileLockOn } from '@engine/world/actor/util';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';

/** druid_shooting_star, which goes with everything that is blessed or changed here, and draws a ghast out of the unseen. */
const STAR = 268;
/** In the client's cycles, for each tile it has to go. */
const PER_TILE = 10;
const SEEN_FROM = 15;

/** Heights in the script's own measure, and times in cycles. */
export interface Star {
    height: number;
    landsAt: number;
    delay: number;
    slope: number;
    /** How long it flies, besides what each tile takes; or the moment in which it lands, however far. */
    flight: number | { lands: number };
    offset?: number;
}

/** A star from one tile to another, or to somebody it follows; seen by everybody of that instance who is near. */
export const flies = (
    { height, landsAt, delay, slope, flight, offset = 0 }: Star,
    from: Position,
    to: Position,
    instance: WorldInstance,
    follows?: Actor,
): void => {
    const distance = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
    const lands = typeof flight === 'number' ? delay + flight + distance * PER_TILE : flight.lands;
    for (const viewer of activeWorld.findNearbyPlayers(from, SEEN_FROM * 2 + 1, instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            to.x - from.x,
            to.y - from.y,
            STAR,
            height,
            landsAt,
            lands,
            follows ? projectileLockOn(follows) : 0,
            delay,
            slope,
            offset,
        );
    }
};
