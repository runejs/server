import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';

/**
 * Aggression tolerance, as OSRS has it (the OSRS wiki's Tolerance page; 2004scape has none, and 435 is late 2006): a
 * player who stays ten minutes within their tolerance regions is no longer set upon by the aggressive NPCs there.
 *
 * Each player has two regions, 21 by 21 tiles, each reaching ten tiles every way from where it was set. Leaving both
 * sets the first afresh on the tile the player stepped out to, the older first becoming the second, and starts the
 * ten minutes again. Both start on the player's tile when they log in. A fight already going carries on; tolerance
 * only keeps an NPC from starting one.
 */
export const TOLERANCE_TICKS = 1000;
export const TOLERANCE_RADIUS = 10;

interface Tolerance {
    regions: [Position, Position];
    since: number;
}

const tolerances = new WeakMap<Player, Tolerance>();

const within = (centre: Position, at: Position): boolean =>
    centre.level === at.level && Math.max(Math.abs(centre.x - at.x), Math.abs(centre.y - at.y)) <= TOLERANCE_RADIUS;

/**
 * Notes where the player is: outside both regions, the first is set where they are and the ten minutes start over.
 */
export const noteTolerance = (player: Player): void => {
    const at = player.position.copy();
    const now = player.tickQueue.currentTick;
    const tolerance = tolerances.get(player);
    if (!tolerance) {
        tolerances.set(player, { regions: [at, at], since: now });
        return;
    }
    if (tolerance.regions.some(centre => within(centre, at))) {
        return;
    }
    tolerance.regions = [at, tolerance.regions[0]];
    tolerance.since = now;
};

/**
 * Whether the aggressive NPCs where the player stands have got used to them.
 */
export const isTolerated = (player: Player): boolean => {
    noteTolerance(player);
    const tolerance = tolerances.get(player)!;
    return player.tickQueue.currentTick - tolerance.since >= TOLERANCE_TICKS;
};

const followed = new WeakSet<World>();

/**
 * Follows every player's position at the end of each tick of the world, from the first login on, so a walk or a
 * teleport out of their regions is seen even where no NPC is looking. It runs beside the players, not in their tick
 * queues: a task kept in a player's queue holds up the dialogues and cutscenes that wait for it to empty.
 */
export const followTolerance = (world: World): void => {
    if (followed.has(world)) {
        return;
    }
    followed.add(world);
    world.tickComplete.subscribe(() => {
        for (const player of world.playerList) {
            if (player) {
                noteTolerance(player);
            }
        }
    });
};
