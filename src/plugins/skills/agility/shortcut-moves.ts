import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { Glide, LOG_BALANCE, Sound, pDelay, tick, walkOver, walkOverTo } from './obstacles';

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
    WALL_JUMP_DOWN: 2586,
    WALL_LAND: 2588,
    JUTTING_WALL: 2240,
};

export const ShortcutSound = { JUMP_BLADES: 2464, JUMP: 2461, SQUEEZE_OUT: 2490, WALL_JUMP: 2462 };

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
export const hasAgility = (player: Player, needed: number): boolean => {
    if (player.skills.getLevel('agility') >= needed) {
        return true;
    }
    player.sendMessage(`You need an Agility level of ${needed} to use this shortcut.`);
    return false;
};

/** A hurt of `min` to `max` hitpoints, as a slip on a shortcut deals. */
export const hurt = (player: Player, [min, max]: readonly [number, number]): void => {
    dealDamage(player, { damage: randomBetween(min, max) });
};

/**
 * The fence jump, as OSRS records it (Varrock's fence, Burgh de Rott's, the Fremennik strange floor): from beside the
 * fence the player walks back two tiles, and three ticks later runs the two back up (1995, jump_blades) and the next
 * tick jumps two over, to `to` (1603, human_jump_hurdle), each glide 8 to 50 cycles. Resolves the tick after landing.
 */
export const jumpOver = async (player: Player, to: Position): Promise<void> => {
    const [dx, dy] = towards(player.position, to);
    const direction = directionOf(dx, dy);
    const beside = player.position;
    await walkOverTo(player, new Position(beside.x - 2 * dx, beside.y - 2 * dy, beside.level));
    await pDelay(2);
    player.playAnimation(Seq.FENCE_JUMP);
    player.playSound(ShortcutSound.JUMP_BLADES);
    player.exactMove(beside, 50, direction, false, 8);
    await tick();
    player.playAnimation(Seq.HURDLE_JUMP);
    player.exactMove(to, 50, direction, false, 8);
    await tick();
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

/** A cliffside scramble: across the rocks to `to` in one climb (1148) lasting `ticks`, as Trollheim's easy one. */
export const scramble = async (player: Player, to: Position, ticks: number): Promise<void> => {
    const [dx, dy] = towards(player.position, to);
    player.playAnimation({ id: Seq.CLIMB_ROCKS, delay: 10 });
    player.playSound(Sound.CLIMBING_LOOP, ticks);
    player.exactMove(to, ticks * CYCLES, directionOf(dx, dy));
    await pDelay(ticks - 1);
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

/**
 * A slippery log, as East Ardougne's and the one north of the Sinclair Mansion are recorded, both ways (OSRS cap1444
 * t861, cap787 t711; r230 #359 t6802, t7014, t7046): two ticks after arriving the line, the log-balance gait and two tiles
 * of it with log_balance ×2; the next tick the other two, and the line that it is done; the gait off and the XP three
 * ticks later.
 */
export const crossLog = async (player: Player, dx: number, dy: number, xp: number): Promise<void> => {
    await pDelay(1);
    player.sendMessage('You attempt to walk across the slippery log.');
    player.overrideStance(LOG_BALANCE);
    player.playSound(Sound.LOG_BALANCE, 2);
    await walkOver(player, dx / 2, dy / 2, 'run');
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
