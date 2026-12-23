import { activeWorld } from '@engine/world';
import { standsFor } from '@engine/world/script-length';

/** The most players `scale_by_playercount` counts. */
const PLAYER_CAP = 2000;

/**
 * How long something stays gone that comes back sooner on a full world: Lost City's `scale_by_playercount`,
 * `base * (4000 - players) / 4000`, half at 2000 players and beyond, and a tick less, as whatever a script puts in the world
 * ({@link standsFor}). To the nearest tick, where Lost City rounds down: with a player or two on, a rock given 10 is seen empty
 * for the 9 that OSRS records (1,248 of them), not for 8.
 */
// UNVERIFIED (CW-60): that a full world hurries any of them is Lost City 377's alone; OSRS has dropped it, and its recordings show
// none. A word from Jagex of 2006, or a film of a rock on a full world, would settle it.
export const respawnTicks = (base: number, players: number): number =>
    standsFor(Math.round((base * (4000 - Math.min(players, PLAYER_CAP))) / 4000));

/** How many players are on, for the respawns that shorten with them. */
export const playersOnline = (): number => activeWorld?.playerList.filter(Boolean).length ?? 0;
