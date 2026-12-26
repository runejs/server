import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';

/** Where a player stands, as the clients are told: the tile, and whose copy of the world it is in. */
export interface Standing {
    position: Position;
    instance: WorldInstance;
}

/** How far a script may put a player for the clients to walk them there. */
const WALKED_WITHIN = 2;

/**
 * Whether a player whom a script has put on another tile is walked there by the clients, and does not appear on it: on the same floor, no more than
 * two tiles from where they last saw them. So Lost City's engine has its `p_teleport` (PathingEntity's `jump`), and so it is recorded: OSRS sends
 * two tiles in one tick at walking speed at 309 places, which nobody walks by themselves. On the log by Shilo Village they come in the two ticks in
 * which Lost City's script has such a teleport (cap1106 t2140), under Brimhaven's arena it is the step aside after a fall (cap1863 t1979).
 *
 * The scripts' other word, `p_telejump`, appears however near. Those of its places that we have are all further off than that, or on another floor.
 */
export const isShortStep = (seen: Standing | null, { position, instance }: Standing): boolean =>
    seen !== null &&
    seen.instance === instance &&
    seen.position.level === position.level &&
    Math.max(Math.abs(seen.position.x - position.x), Math.abs(seen.position.y - position.y)) <= WALKED_WITHIN;
