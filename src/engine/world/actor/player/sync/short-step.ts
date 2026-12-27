import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';

/** Where a player stands, as the clients are told: the tile, and whose copy of the world it is in. */
export interface Standing {
    position: Position;
    instance: WorldInstance;
}

const isWithin = (tiles: number, seen: Standing | null, { position, instance }: Standing): boolean =>
    seen !== null &&
    seen.instance === instance &&
    seen.position.level === position.level &&
    Math.max(Math.abs(seen.position.x - position.x), Math.abs(seen.position.y - position.y)) <= tiles;

/** How far a script may put a player for the clients to walk them there. */
const WALKED_WITHIN = 2;

/**
 * Whether a player whom a script has put on another tile is walked there by the clients, and does not appear on it: on the same floor, no more than
 * two tiles from where they last saw them. So Lost City's engine has its `p_teleport` (PathingEntity's `jump`), and so it is recorded: OSRS sends
 * two tiles in one tick at walking speed at 344 places, which nobody walks by themselves. On the log by Shilo Village they come in the two ticks in
 * which Lost City's script has such a teleport (cap1106 t2140), under Brimhaven's arena it is the step aside after a fall (cap1863 t1979).
 *
 * The scripts' other word, `p_telejump`, which appears however near, is `Player.appearAt`.
 */
export const isShortStep = (seen: Standing | null, now: Standing): boolean => isWithin(WALKED_WITHIN, seen, now);

/** As far as the client of 2006 can be told of a new tile without putting the player there at once (Actor.method787). */
const GLIDED_WITHIN = 8;

/**
 * Whether the clients may be left to glide a player to another tile by themselves. Told to have them appear there as well, they put them on the far tile
 * at once and slide them back to the near one in the cycles before the glide begins: the leaper of a stepping stone was seen over the water, back, and
 * across. Today's game sends one and the same glide either way (741, 749, 840, 1603), so its client makes nothing of it.
 */
export const isGlided = (seen: Standing | null, now: Standing): boolean => isWithin(GLIDED_WITHIN, seen, now);
