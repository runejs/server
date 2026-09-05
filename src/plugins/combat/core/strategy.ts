import type { Actor } from '@engine/world/actor/actor';

/**
 * How an attacker fights: melee with the wielded weapon, an NPC with its config, later a bow or a spell. The
 * loop decides when to swing; the strategy decides what a swing is.
 */
export interface AttackStrategy {
    /**
     * Whether the attacker can hit the target from where they stand.
     */
    reach(attacker: Actor, target: Actor): boolean;
    /**
     * Ticks between swings.
     */
    speed(attacker: Actor): number;
    /**
     * One swing: the animation, the rolls, and the hits queued on the target.
     */
    perform(attacker: Actor, target: Actor): void | Promise<void>;
    /**
     * Called once when the fight ends for the attacker, however it ends.
     */
    ended?(attacker: Actor): void;
}
