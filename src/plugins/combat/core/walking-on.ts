import type { Player } from '@engine/world/actor/player/player';

/**
 * Whether the player is on their way somewhere: tiles of a walk are still ahead of them. Auto-retaliate leaves such a
 * player alone, so that they can run from a fight. Lost City 377 asks `busy2 = false` of a player before they hit
 * back (auto_retaliate.rs2, for NPCs and players alike), which is true of one with waypoints left; OSRS recordings
 * show the same player, auto-retaliate on, hit twice on the run without turning, and hitting back once standing.
 *
 * A hit lands before the turn's step is taken, so one on the very tick of the last step still finds that tile ahead
 * and is not answered; the next tick's is. A player held where they stand (bound, or stunned by a dragon spear) is
 * going nowhere, whatever walk they had begun: there the game throws the walk away.
 */
export const isWalkingOn = (player: Player): boolean => player.walkingQueue.moving() && !player.isFrozen();
