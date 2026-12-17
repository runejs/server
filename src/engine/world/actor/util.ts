import type { Actor } from './actor';
import type { Npc } from './npc';
import type { Player } from './player/player';

export const isPlayer = (actor: Actor): actor is Player => actor.type === 'player';
export const isNpc = (actor: Actor): actor is Npc => actor.type === 'npc';

/**
 * The actor a projectile locks on to, as the 435 client reads it: an NPC is its index + 1, a player the negative
 * of its index + 1, and a player's index on the client is its world index + 1 (the login and player sync send it
 * so). The client follows the target as it moves, and lands the projectile on it.
 */
export const projectileLockOn = (target: Actor): number => (isNpc(target) ? target.worldIndex + 1 : -(target.worldIndex + 2));
