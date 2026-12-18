import type { Damage } from '@engine/world/actor/update-flags';
import type { ByteBuffer } from '@runejs/common';

/**
 * The most a byte of the hit block holds.
 */
const BYTE_MAX = 255;

/**
 * The hitpoints a hit block carries, as the 435 client can hold them. It reads the remaining and maximum hitpoints as
 * one unsigned byte each and uses them only for the health bar, 30 pixels times remaining over maximum (Npc.java,
 * MovedStatics). A maximum past a byte is scaled down to 255 with the remaining kept in proportion: never to nothing
 * while the actor lives, and never past the maximum (a boosted or scene-set level draws as a full bar).
 */
export const clientHitpoints = (remaining: number, maximum: number): { remaining: number; maximum: number } => {
    const max = Math.max(1, maximum);
    const left = Math.min(Math.max(0, remaining), max);
    if (max <= BYTE_MAX) {
        return { remaining: left, maximum: max };
    }
    const scaled = left === 0 ? 0 : Math.max(1, Math.round((left * BYTE_MAX) / max));
    return { remaining: scaled, maximum: BYTE_MAX };
};

/**
 * Writes one hit of the update block, player's or NPC's alike: the damage (a byte, so a larger hit shows as 255),
 * its type, then the hitpoints as the client can hold them.
 */
export const putHit = (buffer: ByteBuffer, damage: Damage): void => {
    const { remaining, maximum } = clientHitpoints(damage.remainingHitpoints, damage.maxHitpoints);
    buffer.put(Math.min(Math.max(0, damage.damageDealt), BYTE_MAX));
    buffer.put(damage.damageType.valueOf());
    buffer.put(remaining);
    buffer.put(maximum);
};
