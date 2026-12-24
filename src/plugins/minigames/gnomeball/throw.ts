import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { projectileLockOn } from '@engine/world/actor/util';
import type { Position } from '@engine/world/position';

const BALL_IN_THE_AIR = 55;
const START_OFFSET = 11;
/** The client's cycles a tile takes a ball. */
const CYCLES_A_TILE = 5;
const SEEN_FROM = 31;

export interface Flight {
    startHeight: number;
    endHeight: number;
    /** The cycles until it leaves the hand. */
    delay: number;
    slope: number;
    /** The cycles it takes over those for its distance. */
    length: number;
}

/** Throws a ball to somebody, whom it follows, or to a tile; the client's cycle it lands on. */
export const throwBall = (from: Actor, to: Actor | Position, { startHeight, endHeight, delay, slope, length }: Flight): number => {
    const target = 'position' in to ? to : null;
    const at = target ? target.position : (to as Position);
    const { position } = from;
    const distance = Math.max(Math.abs(at.x - position.x), Math.abs(at.y - position.y));
    const lands = delay + length + distance * CYCLES_A_TILE;
    for (const viewer of activeWorld.findNearbyPlayers(position, SEEN_FROM, from.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            position,
            at.x - position.x,
            at.y - position.y,
            BALL_IN_THE_AIR,
            startHeight,
            endHeight,
            lands,
            target ? projectileLockOn(target) : 0,
            delay,
            slope,
            START_OFFSET,
        );
    }
    return lands;
};
