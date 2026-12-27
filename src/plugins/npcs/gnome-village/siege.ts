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

/** The side of the square it is seen from: 27 tiles off somebody saw the catapult throw, and a stone come down (OSRS 4005, t428). */
export const SEEN_FROM = 97;

/** Shows what comes down on a tile to everybody who sees so far; the engine shows a graphic on a tile sixteen tiles around. */
export const showsWhereItLands = (instance: WorldInstance, graphic: number, at: Position): void => {
    for (const { outgoingPackets } of activeWorld.findNearbyPlayers(at, SEEN_FROM, instance.instanceId)) {
        outgoingPackets.sendStationaryGraphic(at, graphic);
    }
};

/** Shows a shot to everybody about where it is thrown from. */
export const throwsStone = (instance: WorldInstance, shot: Shot, to: Position): void => {
    const { id, from, startHeight, endHeight, delay, lands, slope, offset } = shot;
    for (const { outgoingPackets } of activeWorld.findNearbyPlayers(from, SEEN_FROM, instance.instanceId)) {
        outgoingPackets.sendProjectile(from, to.x - from.x, to.y - from.y, id, startHeight, endHeight, lands, 0, delay, slope, offset);
    }
};
