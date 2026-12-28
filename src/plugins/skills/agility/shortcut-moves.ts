import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Glide, LOG_BALANCE, Sound, fallDamage, hurt as hurtBy, keepsFooting, pDelay, tick, walkOver, walkOverTo } from './obstacles';

/**
 * The moves the 2005 and 2006 shortcuts are made of, as OSRS was recorded making them (rune-js-research,
 * research/captures/agility_uses.txt): the recorded shortcuts use them as they were seen, the unrecorded ones borrow
 * the move of the recorded shortcut most like them.
 */

/** Animations, by the 435 cache's numbers. */
export const Seq = {
    FENCE_JUMP: 1995,
    HURDLE_JUMP: 1603,
    CLIMB_DOWN_ROCKS: 740,
    CLIMB_FALL: 739,
    STUMBLE: 764,
    PIPE: 749,
    CLIMB_ROCKS: 1148,
    STONE_LEAP: 769,
    SPOT_JUMP: 741,
    CLIMB_UP: 828,
    CLIMB_DOWN: 827,
    CREVICE_ENTER: 2594,
    CREVICE_WALK: 2590,
    CREVICE_LEAVE: 2595,
    RAILING_SQUEEZE: 746,
    WALL_JUMP_UP: 2585,
    WALL_JUMP_DOWN: 2586,
    WALL_LAND: 2588,
    DIVE: 1115,
};

export const ShortcutSound = { JUMP_BLADES: 2464, JUMP: 2461, SQUEEZE_OUT: 2490, WALL_JUMP: 2462, WALL_JUMP_UP: 2468 };

/** Client cycles in a tick. */
const CYCLES = 30;

export const directionOf = (dx: number, dy: number): 0 | 1 | 2 | 3 =>
    (dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx > 0 ? Glide.EAST : Glide.WEST) as 0 | 1 | 2 | 3;

export const towards = (from: Position, to: Position): [number, number] => [Math.sign(to.x - from.x), Math.sign(to.y - from.y)];

const offset = (player: Player, dx: number, dy: number): Position =>
    new Position(player.position.x + dx, player.position.y + dy, player.position.level);

/**
 * Walks the player by their own route to a tile a shortcut is used from, when that is not beside the object (a stone
 * two tiles over water), and waits for them to stand on it: false when there is no way there or they never arrive.
 */
export const walkUpTo = async (player: Player, tile: Position, ticks = 20): Promise<boolean> => {
    if (player.position.equals(tile)) {
        return true;
    }
    if (!player.pathfinding.walkToReach((x, y) => x === tile.x && y === tile.y)) {
        return false;
    }
    for (let waited = 0; waited < ticks && !player.position.equals(tile); waited++) {
        await tick();
    }
    return player.position.equals(tile);
};

/** Whether the player has the level, and if not, tells them. */
export const hasAgility = (
    player: Player,
    needed: number,
    refusal = `You need an Agility level of ${needed} to use this shortcut.`,
): boolean => {
    if (player.skills.getLevel('agility') >= needed) {
        return true;
    }
    player.sendMessage(refusal);
    return false;
};

/** A hurt of `min` to `max` hitpoints, as a slip on a shortcut deals, in the tick of the slip (WR-18). */
export const hurt = (player: Player, [min, max]: readonly [number, number]): void => {
    dealDamage(player, { damage: randomBetween(min, max), atOnce: true });
};

/** A leap with a run-up: where the run begins, where the player takes off, and where they come down. */
export interface Leap {
    runsFrom: Position;
    takesOffAt: Position;
    lands: Position;
}

/**
 * A leap with a run-up, as OSRS records it (Varrock's fence, Burgh de Rott's, both strange floors): the player walks back to where the
 * run begins, three ticks later runs up (1995, jump_blades) and the next tick jumps (1603, human_jump_hurdle), each glide 8 to 50 cycles.
 * What comes as they jump is the caller's. Resolves the tick after.
 */
export const runAndLeap = async (
    player: Player,
    { runsFrom, takesOffAt, lands }: Leap,
    asTheyJump: () => void = () => undefined,
): Promise<void> => {
    const direction = directionOf(...towards(takesOffAt, lands));
    await walkOverTo(player, runsFrom);
    await pDelay(1);
    player.playAnimation(Seq.FENCE_JUMP);
    player.playSound(ShortcutSound.JUMP_BLADES);
    player.exactMove(takesOffAt, 50, direction, false, 8);
    await tick();
    asTheyJump();
    player.playAnimation(Seq.HURDLE_JUMP);
    player.exactMove(lands, 50, direction, false, 8);
    await tick();
};

/** {@link runAndLeap} over what the player stands beside: two tiles back, and two over from where they stood. */
export const jumpOver = (player: Player, [dx, dy]: [number, number], asTheyJump?: () => void): Promise<void> => {
    const takesOffAt = player.position;
    const leap = { runsFrom: offset(player, -2 * dx, -2 * dy), takesOffAt, lands: offset(player, 2 * dx, 2 * dy) };
    return runAndLeap(player, leap, asTheyJump);
};

/** A pipe: through in squeezes of the given lengths (749, recorded as two of three tiles in the dungeon pipes). */
export const squeezePipe = async (player: Player, dx: number, dy: number, squeezes: readonly number[]): Promise<void> => {
    const direction = directionOf(dx, dy);
    await tick();
    for (const [index, tiles] of squeezes.entries()) {
        player.playAnimation({ id: Seq.PIPE, delay: index === 0 ? 30 : 0 });
        player.exactMove(offset(player, tiles * dx, tiles * dy), 126, direction, false, 30);
        await pDelay(3);
        player.playSound(Sound.SQUEEZE_IN);
        if (index < squeezes.length - 1) {
            await tick();
        }
    }
};

/** With the back to a jutting wall, by the way one goes (human_speartrap_walk_sidestep_long and _caught, side_hurt), and their likes to the other side. */
const PAST_WALL = {
    north: { passes: 3277, isCaught: 3279, struggles: 2592 },
    south: { passes: 3276, isCaught: 3278, struggles: 2593 },
} as const;
/** Two tiles, the wall on the one between: the glides' first and last client cycle. */
const PASSES = { from: 28, to: 124 } as const;
const IS_CAUGHT = { from: 28, to: 48 } as const;
const COMES_FREE = { from: 10, to: 30 } as const;
const STRUGGLES = 3;
/**
 * UNVERIFIED (CW-1): how much. Two hits of 2 on the one player recorded, whose hitpoints nobody saw; Cairn Isle's rocks hurt twice as well, each a twentieth
 * and one, which would be 2 from 20 hitpoints to 39. Somebody caught in a recording of their own would tell.
 */
const WALL_HURTS = { times: 2, share: 0.05 } as const;

/**
 * Past a jutting wall (OSRS 359 t4523 to t4941 and 1843 t3856 to t4062, eight times alike): the line, the squeeze and its sound, and five ticks on out of it.
 * Whoever is caught (359, t5599) stands on the wall's own tile, struggles from the second tick to the fourth, and dives free, hurt the tick after.
 */
export const squeezePastWall = async (player: Player, to: Position, isSure: boolean): Promise<void> => {
    const [dx, dy] = towards(player.position, to);
    const direction = directionOf(dx, dy);
    const moves = dy > 0 ? PAST_WALL.north : PAST_WALL.south;
    player.sendMessage('You try to squeeze past.');
    player.playSound(Sound.SQUEEZE_IN);
    if (isSure) {
        player.playAnimation(moves.passes);
        player.exactMove(to, PASSES.to, direction, false, PASSES.from);
        await pDelay(4);
        player.playSound(ShortcutSound.SQUEEZE_OUT);
        return;
    }
    // Nobody comes back into the world inside the wall
    const isThrough = evenIfTheyLeave(player, () => {
        if (!player.position.equals(to)) {
            player.teleport(to.copy());
        }
    });
    player.playAnimation(moves.isCaught);
    player.exactMove(offset(player, dx, dy), IS_CAUGHT.to, direction, false, IS_CAUGHT.from);
    await pDelay(1);
    for (let time = 0; time < STRUGGLES; time++) {
        player.playAnimation(moves.struggles);
        await tick();
    }
    player.playAnimation(Seq.DIVE);
    player.exactMove(to, COMES_FREE.to, direction, false, COMES_FREE.from);
    isThrough();
    await tick();
    const damage = fallDamage(player, WALL_HURTS.share);
    for (let time = 0; time < WALL_HURTS.times; time++) {
        hurtBy(player, damage);
    }
};

/** Ten client cycles into a scramble it begins, and is heard: so 8 of 9 recorded (OSRS 1463 and 739 at Trollheim, 2950 at Waterbirth and Shilo Village). */
const SCRAMBLES_AFTER = 10;

/**
 * A cliffside scramble: across the rocks to `to` in one climb (1148) lasting `ticks`, as Trollheim's easy one, and stopped as they are over: so all 53
 * recorded. How often its sound is played is each place's own, once a tick unless told.
 */
export const scramble = async (player: Player, to: Position, ticks: number, isHeard: number = ticks): Promise<void> => {
    const [dx, dy] = towards(player.position, to);
    player.playAnimation({ id: Seq.CLIMB_ROCKS, delay: SCRAMBLES_AFTER });
    player.playSound(Sound.CLIMBING_LOOP, isHeard, SCRAMBLES_AFTER);
    player.exactMove(to, ticks * CYCLES, directionOf(dx, dy));
    await pDelay(ticks - 1);
    player.stopAnimation();
};

/** Stepping stones: a jump (741, jump) a tick onto each tile of the path, as Brimhaven dungeon's. */
export const hopStones = async (player: Player, path: readonly Position[]): Promise<void> => {
    for (const stone of path) {
        const [dx, dy] = towards(player.position, stone);
        player.playAnimation(Seq.SPOT_JUMP);
        player.playSound(ShortcutSound.JUMP);
        player.exactMove(stone, 30, directionOf(dx, dy), false, 15);
        await tick();
    }
};

/** Going under and swimming (human_falling, human_swim_ready and human_swim), and the splash (watersplash). */
export const GOING_UNDER = scriptedStance(766, 766);
export const SWIMMING = scriptedStance(773, 772, 773);
export const WATERSPLASH = 68;

/** The way a river takes a player who falls off a log over it. */
export interface River {
    /** Where they go in, and which way the water runs: two tiles at a time. */
    into: Position;
    flow: readonly [number, number];
    /** Where it turns them to the bank, the water's edge, and the bank. */
    turn: Position;
    edge: Position;
    bank: Position;
}

/** How a log is fallen off: the odds of not, the river (by whether they were going east or north), the XP and the hurt. */
export interface Slip {
    low: number;
    high: number;
    river: (onward: boolean) => River;
    xp: number;
    damage: (player: Player) => number;
}

/**
 * Off a log and down the river, as Lost City 377 has it at Shilo Village's: the stumble, the splash, two stretches of swimming
 * and out on the bank. The XP and the hurt are the log's own.
 */
export const washAshore = async (player: Player, { into, flow, turn, edge, bank }: River): Promise<void> => {
    const { x, y, level } = player.position;
    player.sendMessage('You lose your footing and fall into the water.');
    player.overrideStance(GOING_UNDER);
    player.playAnimation({ id: Seq.STUMBLE, delay: 5 });
    player.face(new Position(x + flow[0], y + flow[1], level), false, false, false);
    await pDelay(0);
    player.playSound(Sound.POOL_PLOP);
    player.exactMove(into, 9, directionOf(...flow), false, 6);
    player.instance.playGraphic(into, WATERSPLASH, 0, 3);
    player.overrideStance(SWIMMING);
    await pDelay(0);
    player.sendMessage("You're being washed down the river.");
    for (let stretch = 0; stretch < 2; stretch++) {
        player.teleport(offset(player, ...flow));
        await pDelay(1);
    }
    player.sendMessage("You feel like you're drowning...");
    player.teleport(turn.copy());
    await pDelay(1);
    player.sendMessage('You finally come to shore.');
    player.teleport(edge.copy());
    await pDelay(1);
    player.overrideStance(null);
    await walkOverTo(player, bank);
};

/**
 * A slippery log, as East Ardougne's and the one north of the Sinclair Mansion are recorded, both ways (OSRS cap1444
 * t861, cap787 t711; r230 #359 t6802, t7014, t7046): two ticks after arriving the line, the log-balance gait and two tiles
 * of it with log_balance ×2; the next tick the other two, and the line that it is done; the gait off and the XP three
 * ticks later.
 */
export const crossLog = async (player: Player, dx: number, dy: number, xp: number, slip: Slip): Promise<void> => {
    await pDelay(1);
    player.sendMessage('You attempt to walk across the slippery log.');
    player.overrideStance(LOG_BALANCE);
    player.playSound(Sound.LOG_BALANCE, 2);
    await walkOver(player, dx / 2, dy / 2, 'run');
    if (!keepsFooting(player, slip.low, slip.high)) {
        await washAshore(player, slip.river(dx + dy > 0));
        player.skills.addExp('agility', slip.xp);
        hurtBy(player, slip.damage(player));
        return;
    }
    player.sendMessage('You make it across the log without any problems.');
    player.playSound(Sound.LOG_BALANCE, 2);
    await walkOver(player, dx / 2, dy / 2, 'run');
    await pDelay(1);
    player.overrideStance(null);
    player.skills.addExp('agility', xp);
};

/**
 * A leap onto a stepping stone a tile away, as OSRS records it (r230 #355: the stones by the Champions' Guild and those by
 * Shilo Village, whose cycles differ a little). Resolves two ticks later, when it tells whether the player kept their feet.
 */
export const leapToStone = async (
    player: Player,
    stone: Position,
    cycles: { animation: number; sound: number; start: number; end: number },
): Promise<void> => {
    const [dx, dy] = towards(player.position, stone);
    player.sendMessage('You attempt to balance on the stepping stone.');
    player.playAnimation({ id: Seq.STONE_LEAP, delay: cycles.animation });
    player.playSound(ShortcutSound.JUMP, 1, cycles.sound);
    player.exactMove(stone, cycles.end, directionOf(dx, dy), false, cycles.start);
    await pDelay(1);
};

/** A crevice: in a tile (2594), through all but the last (2590), out the last (2595), as the Fremennik one. */
export const squeezeCrevice = async (player: Player, dx: number, dy: number, tiles: number): Promise<void> => {
    const direction = directionOf(dx, dy);
    player.playAnimation(Seq.CREVICE_ENTER);
    player.playSound(Sound.SQUEEZE_IN);
    player.exactMove(offset(player, dx, dy), 30, direction);
    await tick();
    player.playAnimation(Seq.CREVICE_WALK);
    player.exactMove(offset(player, (tiles - 2) * dx, (tiles - 2) * dy), 30, direction);
    await tick();
    player.playAnimation(Seq.CREVICE_LEAVE);
    player.playSound(ShortcutSound.SQUEEZE_OUT);
    player.exactMove(offset(player, dx, dy), 30, direction);
    await tick();
    player.sendMessage('You climb your way through the narrow crevice.');
};

/** A railing: a tile through it (746, squeeze-out). */
export const squeezeRailing = async (player: Player, to: Position): Promise<void> => {
    const [dx, dy] = towards(player.position, to);
    player.playAnimation(Seq.RAILING_SQUEEZE);
    player.playSound(ShortcutSound.SQUEEZE_OUT);
    player.exactMove(to, 30, directionOf(dx, dy), false, 15);
    await pDelay(1);
};
