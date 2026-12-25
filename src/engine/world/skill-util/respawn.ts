import { activeWorld } from '@engine/world';
import { standsFor } from '@engine/world/script-length';
import { serverConfig } from '@server/game/game-server';

/** The most players `scale_by_playercount` counts. */
const PLAYER_CAP = 2000;

/**
 * How long something stays gone that comes back sooner on a full world, a rock, a tree, a stall or a monster. "On a full server the
 * respawn time is around half of the time on an empty world" (tip.it's mining guide, 2 October 2006). By Lost City's `scale_by_playercount`,
 * and its engine's same reckoning for monsters (World.removeNpc), `base * (4000 - players) / 4000`, half at 2000 players and beyond, and a tick less, as whatever a script puts in the world
 * ({@link standsFor}). To the nearest tick, where Lost City rounds down: with a player or two on, a rock given 10 is seen empty
 * for the 9 that OSRS records (1,248 of them), not for 8.
 */
// UNVERIFIED (CB-77): that it holds for monsters as for rocks and stalls, of which alone tip.it speaks; for them it is Lost City 377's, and
// OSRS's times, which do not change with the players, are half of Lost City's for 61 kinds of 99. That the half is reached at 2,000 players
// is Lost City's too. A film of 2006 of one monster killed twice on a quiet world would settle the first.
export const respawnTicks = (base: number, players: number): number =>
    standsFor(Math.round((base * (4000 - Math.min(players, PLAYER_CAP))) / 4000));

/**
 * How many players the respawns that shorten with them count: those who are on, and never fewer than the server's config says
 * (`respawnsAsWith`), so that a small server need not wait as long as an empty world of 2006.
 */
export const playersOnline = (): number => Math.max(activeWorld?.playerList.filter(Boolean).length ?? 0, serverConfig?.respawnsAsWith ?? 0);
