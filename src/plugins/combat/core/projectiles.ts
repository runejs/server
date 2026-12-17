import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { isNpc } from '@engine/world/actor/util';

/**
 * How far away a player still sees the projectile: the client's view of the map.
 */
const VIEW_DISTANCE = 15;

/**
 * The flight of an arrow as the game sends it, in client cycles: it leaves forty-one cycles after the swing
 * from a height of forty, and takes five cycles a tile plus five to come down to thirty-six.
 */
const ARROW = { startHeight: 40, endHeight: 36, delay: 41, length: 5, cyclesPerTile: 5 };

/**
 * Shows every player in view a projectile flying from the attacker to the target, locked on to the target so
 * the client follows it if it moves.
 */
export const fireProjectile = (attacker: Actor, target: Actor, graphic: number, distance: number): void => {
    const from = attacker.position;
    const lockon = isNpc(target) ? target.worldIndex + 1 : -(target.worldIndex + 1);
    const duration = ARROW.delay + ARROW.length + distance * ARROW.cyclesPerTile;
    for (const viewer of activeWorld.findNearbyPlayers(from, VIEW_DISTANCE * 2 + 1, attacker.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            target.position.x - from.x,
            target.position.y - from.y,
            graphic,
            ARROW.startHeight,
            ARROW.endHeight,
            duration,
            lockon,
            ARROW.delay,
        );
    }
};
