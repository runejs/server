import { activeWorld } from '@engine/world';
import type { HoldOptions } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { dealDamage } from '@plugins/combat/core/hits';

/**
 * What every agility obstacle does, after 2004Scape's skill_agility/scripts/agility.rs2: climbing like a ladder,
 * walking a log or a rope a tile a tick in its own gait, gliding (exactmove), and keeping a course's lap.
 */

/** The ladder reach every net and branch climb plays (2004Scape's human_reachforladder). */
export const CLIMB = 828;

/** The log-balance gait (human_walk_logbalance_ready, human_walk_logbalance), on logs and tightropes alike. */
export const LOG_BALANCE = scriptedStance(763, 762);

/** The climbing gait over rocks (human_climbing_ready, human_climbing). */
export const CLIMBING = scriptedStance(738, 737);

/**
 * Agility's sounds, as Lost City's 377 scripts play them (sound_synth). The numbers are the 435 cache's own: each matched
 * byte for byte against Lost City's named .synth files, and the same as OSRS's gamevals.
 */
export const Sound = {
    LOG_BALANCE: 2470,
    TIGHTROPE: 2495,
    SQUEEZE_IN: 2489,
    SWING_ACROSS: 2494,
    BALANCING_LEDGE: 2451,
    CLIMB_WALL: 2453,
    /** jump2, from pillar to pillar: 56 of 56 jumps recorded (OSRS 75 t13517, 1863 t2539); Lost City 377 has jump_no_land there. */
    PILLAR_JUMP: 2462,
    /** As one lands who fell into lava (OSRS cap449 t365). */
    SIZZLE: 2412,
    CLIMBING_LOOP: 2454,
    STUMBLE_LOOP: 2493,
    DOOR_OPEN: 62,
    WATERSPLASH: 2496,
    MONKEYBARS_ON: 2474,
    MONKEYBARS_LOOP: 2466,
    MONKEYBARS_OFF: 2473,
    POOL_PLOP: 1658,
    CLIMB_UNDER: 2452,
} as const;

/** The stumble a player gives as they lose their footing (human_walk_logbalance_stumble). */
const STUMBLE = 764;

/** Glide directions, as the client takes them (2004Scape's ^exact_north and friends). */
export const Glide = { NORTH: 0, EAST: 1, SOUTH: 2, WEST: 3 } as const;
/** The way of a glide that is so many tiles off: north or south, if it is that way at all. */
export const directionOf = (dx: number, dy: number): (typeof Glide)[keyof typeof Glide] =>
    dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx > 0 ? Glide.EAST : Glide.WEST;

/** One server tick. */
export const tick = (): Promise<void> => activeWorld.ticks(1);

/** 2004Scape's `p_delay(n)` in a script: `n + 1` ticks. */
export const pDelay = (n: number): Promise<void> => activeWorld.ticks(n + 1);

/** Whether the player keeps their footing, by their Agility level (2004Scape's `stat_random(agility, low, high)`). */
export const keepsFooting = (player: Player, low: number, high: number): boolean =>
    statRandom(player.skills.getLevel('agility'), low, high);

/** A fall's damage: a share of the player's hitpoints now, plus one (the OSRS wiki's ⌊hitpoints × share⌋ + 1). */
export const fallDamage = (player: Player, share: number): number => Math.floor(player.skills.getLevel('hitpoints') * share) + 1;

/**
 * Runs an obstacle with the player held: they cannot walk off, click or log out until it is over, though the
 * obstacle moves them. Gives up quietly when the player leaves the world mid-obstacle.
 */
export const onObstacle = async (player: Player, obstacle: () => Promise<void>, options: HoldOptions = {}): Promise<void> => {
    const hold = player.lock.hold('cutscene', options);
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
 * 2004Scape's `~forcemove`: walks the player `dx`, `dy` tiles, a tile a tick (two at a run), whatever the map says
 * about the tiles between, in whatever stance they have on. Resolves as they land on the last tile.
 */
export const walkOver = async (player: Player, dx: number, dy: number, speed: 'walk' | 'run' = 'walk'): Promise<void> => {
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    const queue = player.walkingQueue;
    queue.clear();
    queue.valid = true;
    queue.speed = speed;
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
};

/** {@link walkOver} to a tile. */
export const walkOverTo = (player: Player, to: Position): Promise<void> =>
    walkOver(player, to.x - player.position.x, to.y - player.position.y);

/**
 * 2004Scape's `~agility_force_move`: walks the player `dx`, `dy` tiles a tile a tick in a gait of the obstacle's,
 * whatever the map says about the tiles between, then takes the gait off and gives the XP.
 */
export const forceWalk = async (player: Player, dx: number, dy: number, stance: readonly number[], xp: number): Promise<void> => {
    player.overrideStance(stance);
    await walkOver(player, dx, dy);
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

/**
 * 2004Scape's `~agility_exactmove`: the animation (after `animDelay` client cycles), the glide from where the player
 * stands to `to` between `startCycle` and `endCycle`, and the script's p_delay(`delay`) after it.
 */
export const glide = async (
    player: Player,
    animation: number,
    animDelay: number,
    to: Position,
    startCycle: number,
    endCycle: number,
    direction: number,
    delay: number,
): Promise<void> => {
    player.playAnimation({ id: animation, delay: animDelay });
    player.exactMove(to, endCycle, direction as 0 | 1 | 2 | 3, false, startCycle);
    await pDelay(delay);
};

/**
 * 2004Scape's `~agility_delay_fail`: the stumble, facing the fall, and two ticks later the player is down where
 * they fell, and hurt with the landing, and with the sound of what they land in (`landsWith`). The line comes with the stumble, where 2004Scape has it with the landing: so recorded on the
 * Wilderness course's stones (OSRS cap449 t363 to t365), as are the words of every other stumble on record.
 */
export const stumbleAndFall = async (
    player: Player,
    face: Position,
    landing: Position,
    damage: number,
    message: string,
    landsWith?: number,
): Promise<void> => {
    player.playAnimation(STUMBLE);
    player.playSound(Sound.STUMBLE_LOOP, 10);
    player.sendMessage(message);
    player.face(face, false, false, false);
    await pDelay(1);
    player.teleport(landing);
    dealDamage(player, { damage, atOnce: true });
    if (landsWith !== undefined) {
        player.playSound(landsWith);
    }
    await pDelay(0);
};

/**
 * Lost City 377's `~damage_self`: the hit, in the script's own tick with its line, and a cry of pain for it, as for every hit
 * (hit-sounds.plugin.ts): so recorded in Taverley's pipe (OSRS cap1437 t146), on Cairn Isle's rocks (cap73 t2817) and under the arena's plank (cap1863 t1980).
 */
export const hurt = (player: Player, damage: number): void => {
    dealDamage(player, { damage, atOnce: true });
};

/** Lost City 377's `~agility_instant_fail`: the player is down where they fell at once, hurt, and told how. */
export const fall = (player: Player, landing: Position, damage: number, message: string): void => {
    player.teleport(landing);
    hurt(player, damage);
    player.sendMessage(message);
};
