import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { glide, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { directionOf } from '@plugins/skills/agility/shortcut-moves';
import type { LandscapeObject } from '@runejs/filestore';
import { type Obstacle, type ObstacleKind, type Trap, type TrapKind, obstacleAt, trapsAt, wayAcross } from './maze-map';
import { isInMaze, putOut, runOf, spend } from './maze-run';

/**
 * The maze's traps and what one jumps past in it. Only the tile a player stands on as a tick ends counts, which is how one runs past
 * a trap (the OSRS wiki's Run trick: "All traps in the Rogues' Den minigame allow for this trick"), and past the teeth in the floor
 * of the blades' room too: the film's 41 levels of Agility leave nothing over for them (3gz1D3Zgywc, 1 September 2006). A trap once
 * searched lets that player by for a while, for a level of Thieving.
 *
 * On that film a trap in the floor springs with its line, and three ticks later the player is out. The dive past pendulums, blades
 * and saws is in Jagex's own pictures (Knowledge Base, article 1985), and is the Brimhaven arena's. The costs are that article's.
 *
 * Which movement is whose, Jagex's names for them say, and the cache bears them out: each moves the parts its trap's model is made of.
 *
 * UNVERIFIED (CW-90): what is heard of each trap, put together by Jagex's names for the sounds, and the line for one in a wall. A film or a recording of
 * each springing would settle it.
 */
export const Seq = { SPIKED: 1113, SPRUNG: 2239, CHOKED: 2241, BLOWN_UP: 2242, SEARCH_FLOOR: 2244, SEARCH_WALL: 2246, DIVE: 1115 };
interface Springs {
    /** What the trap does, if it does anything it is not doing already. */
    seq?: number;
    player: number;
    sound: string;
    line: string;
}
const IN_THE_FLOOR = 'You triggered a floor trap!';
const IN_THE_WALL = 'You triggered a wall trap!';
const SPRINGS: Record<TrapKind, Springs> = {
    spikes: { seq: 1111, player: Seq.SPIKED, sound: 'rs:sound/floor_spikes', line: IN_THE_FLOOR },
    explosion: { seq: 2202, player: Seq.BLOWN_UP, sound: 'rs:sound/explosion', line: IN_THE_FLOOR },
    // The plate goes up on its coil in the moment they do
    spring: { seq: 2207, player: Seq.SPRUNG, sound: 'rs:sound/spring_floor', line: IN_THE_FLOOR },
    'wall-spikes': { seq: 2195, player: Seq.SPIKED, sound: 'rs:sound/floor_spikes', line: IN_THE_WALL },
    gas: { seq: 2200, player: Seq.CHOKED, sound: 'rs:sound/gas_hiss', line: IN_THE_WALL },
    crusher: { seq: 2211, player: Seq.SPIKED, sound: 'rs:sound/wall_crusher', line: IN_THE_WALL },
    'spinning-blades': { player: Seq.SPIKED, sound: 'rs:sound/rogue_spinblades_2', line: 'You were hit by the spinning blades!' },
};

/** Beside the dive: what the obstacle does, and what is heard of it. */
const DIVED_PAST: Record<ObstacleKind, { seq?: number; sound: string }> = {
    pendulum: { sound: 'rs:sound/blade_swing' },
    blade: { seq: 1103, sound: 'rs:sound/rogue_timedblades_avoid' },
    'wall-blade': { seq: 2197, sound: 'rs:sound/rogue_scythe_avoid' },
    saw: { seq: 2208, sound: 'rs:sound/saw_rise_and_spin' },
};
const COST = { dive: 3, search: 1 };

/**
 * UNVERIFIED (CW-91): how long a trap that has been searched lets one by. The line says "temporarily", and on film three are searched
 * one after the other, about three ticks each, before the player runs. A film of one coming back to a trap would settle it.
 */
const STAYS_DISARMED = 10;

/** Until when a player may pass each trap they have searched. */
const disarmed = new WeakMap<Player, Map<LandscapeObject, number>>();
const isDisarmed = (player: Player, { object }: Trap): boolean =>
    (disarmed.get(player)?.get(object) ?? Number.NEGATIVE_INFINITY) > player.tickQueue.currentTick;

/** Where each player last stood clear of any obstacle, which says from which side they come to one. */
const cameFrom = new WeakMap<Player, Position>();

const TILL_OUT = 2;
/** Catches the player out: whatever did it, they are held for it, and then put out of the maze. */
export const catchOut = async (player: Player, { player: animation, sound, line }: Omit<Springs, 'seq'>): Promise<void> => {
    await onObstacle(player, async () => {
        player.interaction.cancel();
        player.walkingQueue.clear();
        player.playAnimation(animation);
        player.playSound(sound);
        player.sendMessage(line);
        await pDelay(TILL_OUT);
    });
    // Brian's talk is theirs to click through: nothing waits for it
    void putOut(player);
};

/**
 * Too little left of a skill for what they are at: it gets them, whatever it is. "If you happen to run out of points, you will fail the
 * obstacle and be returned to the entrance" (Jagex, 1985); the OSRS wiki's Rogues' Den has the same of all of them, the contortion bars too.
 *
 * UNVERIFIED (SQ-5): the line, and what is seen and heard. A film or a recording of one who runs out would settle them.
 */
export const tooTired = (player: Player, animation = Seq.SPIKED, skill: 'Agility' | 'Thieving' = 'Agility'): Promise<void> =>
    catchOut(player, { player: animation, sound: 'rs:sound/rogue_pendulum_hit', line: `You don't have enough ${skill} skill left!` });

const spring = (player: Player, { kind, object }: Trap): Promise<void> => {
    const { seq } = SPRINGS[kind];
    if (seq !== undefined) {
        player.instance.animateGameObject(object, seq);
    }
    return catchOut(player, SPRINGS[kind]);
};

export const searchTrap = async (player: Player, trap: Trap): Promise<void> => {
    if (!runOf(player)) {
        return;
    }
    if (!spend(player, 'thieving', COST.search)) {
        await spring(player, trap);
        return;
    }
    await onObstacle(player, async () => {
        const inTheFloor = SPRINGS[trap.kind].line === IN_THE_FLOOR;
        player.playAnimation(inTheFloor ? Seq.SEARCH_FLOOR : Seq.SEARCH_WALL);
        await pDelay(1);
        player.playSound('rs:sound/disarm_trap');
        player.sendMessage('You temporarily disarm the trap!');
        const traps = disarmed.get(player) ?? new Map<LandscapeObject, number>();
        disarmed.set(player, traps.set(trap.object, player.tickQueue.currentTick + STAYS_DISARMED));
    });
};

const along = (player: Player, axis: 'x' | 'y', to: number): Position => {
    const { x, y, level } = player.position;
    return axis === 'x' ? new Position(to, y, level) : new Position(x, to, level);
};

const FIRST_PENDULUM = { x: 3040, y: 4997 };
/**
 * Gets a player past what is in their way, from the side they came from. It ends whatever they were about: one who has dived lies
 * on the floor, and has to click again (the OSRS wiki: it "cancels previous inputs").
 */
const getPast = async (player: Player, obstacle: Obstacle, from: Position): Promise<void> => {
    const { kind, object, axis, start, deep } = obstacle;
    const way = wayAcross(obstacle, from, player);
    player.interaction.cancel();
    if (!spend(player, 'agility', COST.dive)) {
        await tooTired(player);
        return;
    }
    await onObstacle(player, async () => {
        player.walkingQueue.clear();
        const { seq, sound } = DIVED_PAST[kind];
        if (seq !== undefined) {
            player.instance.animateGameObject(object, seq);
        }
        player.playSound(sound, 1, 20);
        const to = along(player, axis, way > 0 ? start + deep : start - 1);
        await glide(player, Seq.DIVE, 20, to, 30, 49, directionOf(axis === 'x' ? way : 0, axis === 'y' ? way : 0), 1);
    });
    const run = runOf(player);
    if (run && object.x === FIRST_PENDULUM.x && object.y === FIRST_PENDULUM.y) {
        run.far = true;
    }
};

/** What else may catch a player out here, told each tick where they stand and where they stood (the guards and the blades that walk). */
export type Hazard = (player: Player, from: Position) => Promise<void> | undefined;
const hazards = new Map<string, Hazard>();
export const setHazard = (name: string, hazard: Hazard): void => {
    hazards.set(name, hazard);
};

const lookAbout = (player: Player, from: Position): Promise<void> | undefined => {
    for (const hazard of hazards.values()) {
        const caught = hazard(player, from);
        if (caught) {
            return caught;
        }
    }
    const trap = trapsAt(player.position).find(trap => !isDisarmed(player, trap));
    if (trap) {
        return spring(player, trap);
    }
    const obstacle = obstacleAt(player.position);
    if (obstacle) {
        return getPast(player, obstacle, cameFrom.get(player) ?? from);
    }
    cameFrom.set(player, player.position.copy());
    return undefined;
};

const watched = new WeakSet<Player>();
/** Watches a player's step for as long as their run lasts, a tick at a time. */
export const watch = async (player: Player): Promise<void> => {
    if (watched.has(player) || !runOf(player)) {
        return;
    }
    watched.add(player);
    cameFrom.set(player, player.position.copy());
    try {
        let from = player.position.copy();
        for (await activeWorld.ticks(1); player.inWorld && runOf(player) && isInMaze(player); await activeWorld.ticks(1)) {
            // One a script holds is left alone, and so is one who has just walked up to something: it may be the trap they mean to search
            if (!player.lock.has('cutscene') && !player.delayManager.isDelayed() && !isDying(player)) {
                await lookAbout(player, from);
            }
            from = player.position.copy();
        }
    } finally {
        watched.delete(player);
        disarmed.delete(player);
    }
};
