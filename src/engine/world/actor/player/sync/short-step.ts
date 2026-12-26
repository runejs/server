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
 * two tiles from where they last saw them. So Lost City's engine has it (PathingEntity's `jump`), and so it is recorded: of some 398,000 moves
 * of one or two tiles in 501 OSRS recordings not one is a jump, the step aside after a fall in Brimhaven's arena (cap1863 t1979, t1995) among them,
 * which is a script's teleport.
 */
export const isShortStep = (seen: Standing | null, { position, instance }: Standing): boolean =>
    seen !== null &&
    seen.instance === instance &&
    seen.position.level === position.level &&
    Math.max(Math.abs(seen.position.x - position.x), Math.abs(seen.position.y - position.y)) <= WALKED_WITHIN;
