import { activeWorld } from '@engine/world';

/** The most players `scale_by_playercount` counts. */
const PLAYER_CAP = 2000;

/**
 * Lost City's `scale_by_playercount`: a respawn shortens as the world fills, to half at 2000 players and beyond,
 * `base * (4000 - players) / 4000` in whole ticks.
 */
export const respawnTicks = (base: number, players: number): number => Math.floor((base * (4000 - Math.min(players, PLAYER_CAP))) / 4000);

/** How many players are on, for the respawns that shorten with them. */
export const playersOnline = (): number => activeWorld?.playerList.filter(Boolean).length ?? 0;
