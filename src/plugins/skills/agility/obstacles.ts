import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';

/**
 * What every agility obstacle does, after 2004Scape's skill_agility/scripts/agility.rs2: climbing like a ladder,
 * walking a log or a rope a tile a tick in its own gait, gliding (exactmove), and keeping a course's lap.
 */

/** The ladder reach every net and branch climb plays (2004Scape's human_reachforladder). */
export const CLIMB = 828;

/** The log-balance gait (human_walk_logbalance_ready, human_walk_logbalance), on logs and tightropes alike. */
export const LOG_BALANCE = scriptedStance(763, 762);

/** One server tick. */
export const tick = (): Promise<void> => activeWorld.ticks(1);

/**
 * Runs an obstacle with the player held: they cannot walk off, click or log out until it is over, though the
 * obstacle moves them. Gives up quietly when the player leaves the world mid-obstacle.
 */
export const onObstacle = async (player: Player, obstacle: () => Promise<void>): Promise<void> => {
    const hold = player.lock.hold('cutscene');
    try {
        await obstacle();
    } finally {
        hold.release();
    }
};

/**
 * 2004Scape's `~agility_climb_up`: the ladder reach, a tick, the XP, and the player is on the far side (a net, a
 * branch; another floor or not).
 */
export const climb = async (player: Player, xp: number, to: Position): Promise<void> => {
    player.playAnimation(CLIMB);
    await tick();
    player.skills.addExp('agility', xp);
    player.teleport(to);
};

/**
 * 2004Scape's `~agility_force_move`: walks the player `dx`, `dy` tiles a tile a tick in a gait of the obstacle's,
 * whatever the map says about the tiles between, then takes the gait off and gives the XP.
 */
export const forceWalk = async (player: Player, dx: number, dy: number, stance: readonly number[], xp: number): Promise<void> => {
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    player.overrideStance(stance);
    const queue = player.walkingQueue;
    queue.clear();
    queue.valid = true;
    queue.speed = 'walk';
    queue.forced = true;
    const start = player.position;
    // A tile a step towards the end on each axis still short of it, as `~agility_walk` steps
    for (let step = 1; step <= steps; step++) {
        const along = (delta: number) => Math.sign(delta) * Math.min(step, Math.abs(delta));
        queue.add(start.x + along(dx), start.y + along(dy));
    }
    const end = new Position(start.x + dx, start.y + dy, start.level);
    for (let waited = 0; waited <= steps && !player.position.equals(end); waited++) {
        await tick();
    }
    queue.clear();
    queue.speed = null;
    player.overrideStance(null);
    player.skills.addExp('agility', xp);
};

/**
 * A course's lap, kept in the player's save (2004Scape's `%gnome_course_progress`): an obstacle counts when it is
 * the next one or the last one again, and the last obstacle of a lap run in order pays the lap bonus.
 */
export const courseObstacle = (player: Player, course: string, obstacle: number, obstacles: number, lapBonus: number): void => {
    const key = `agility:${course}`;
    let progress = (player.savedMetadata[key] as number | undefined) ?? 0;
    if (progress + 1 >= obstacle) {
        progress = obstacle;
    }
    if (progress === obstacles) {
        player.skills.addExp('agility', lapBonus);
        progress = 0;
    }
    player.savedMetadata[key] = progress;
};
