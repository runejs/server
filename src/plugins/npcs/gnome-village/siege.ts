import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';

/** What a gnomes' engine throws from a tile, by the client's own numbers: cycles of 20 ms from now, and heights as it takes them. */
export interface Shot {
    id: number;
    from: Position;
    startHeight: number;
    endHeight: number;
    delay: number;
    /** The cycle it comes down in. */
    lands: number;
    slope: number;
    offset: number;
}

const SEEN_FROM = 64;

/** Shows a shot to everybody about where it is thrown from. */
export const throwsStone = (instance: WorldInstance, shot: Shot, to: Position): void => {
    const { id, from, startHeight, endHeight, delay, lands, slope, offset } = shot;
    for (const { outgoingPackets } of activeWorld.findNearbyPlayers(from, SEEN_FROM, instance.instanceId)) {
        outgoingPackets.sendProjectile(from, to.x - from.x, to.y - from.y, id, startHeight, endHeight, lands, 0, delay, slope, offset);
    }
};
