import type { Actor } from '@engine/world/actor/actor';
import type { InteractionOutcome } from '@engine/world/actor/interaction';
import type { Position } from '@engine/world/position';

/** What a player's swing is made with, for the places that allow only some. */
export type FightMeans = 'melee' | 'ranged' | 'magic';

/**
 * How an attacker fights: melee with the wielded weapon, an NPC with its config, later a bow or a spell. The
 * loop decides when to swing; the strategy decides what a swing is.
 */
export interface AttackStrategy {
    /** What a player's swing is made with; an NPC's has none. */
    means?: FightMeans;
    /**
     * Whether the attacker can hit the target from where they stand.
     */
    reach(attacker: Actor, target: Actor): boolean;
    /**
     * The tiles to walk to when out of reach, best first; none to route to the target itself.
     */
    approach?(attacker: Actor, target: Actor): Position[];
    /**
     * How the attacker goes after the target: a found route, or straight at it stopping at obstacles. NPCs
     * pursue directly, which is what makes a fence a safe spot. Defaults to a route.
     */
    pursuit?: 'route' | 'direct';
    /**
     * Whether to go on this tick: swing when the timer allows, hold the target without swinging, or end the
     * fight. NPCs use it for their max range and the single-way combat rules. Defaults to attacking.
     */
    check?(attacker: Actor, target: Actor): 'attack' | 'wait' | 'end';
    /**
     * Whether the attacker still has the target at all, asked every tick in reach or not (2004Scape's
     * validateTarget): an NPC's leash from its spawn. False ends the fight. Defaults to holding.
     */
    holds?(attacker: Actor, target: Actor): boolean;
    /**
     * Ticks between swings.
     */
    speed(attacker: Actor): number;
    /**
     * Whether the attacker strikes now though the timer is not up yet (the granite maul's special). Defaults to never.
     */
    hastens?(attacker: Actor): boolean;
    /**
     * One swing: the animation, the rolls, and the hits queued on the target. Returning `false` ends the fight,
     * as an archer's does with the quiver empty.
     */
    perform(attacker: Actor, target: Actor): InteractionOutcome | Promise<InteractionOutcome>;
    /**
     * Called once when the fight ends for the attacker, however it ends.
     */
    ended?(attacker: Actor): void;
}
