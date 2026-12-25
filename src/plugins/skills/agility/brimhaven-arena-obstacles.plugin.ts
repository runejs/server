import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { Glide, LOG_BALANCE, Sound, glide, hurt, keepsFooting, onObstacle, pDelay, walkOver, walkOverTo } from './obstacles';

/**
 * The obstacles between Brimhaven's Agility Arena's platforms, as Lost City's 377 scripts play them (agilityarena.rs2,
 * May 2006): balancing ropes, ropeswings, pillar tops, hand holds, low walls, monkey bars, ledges, logs and planks, and
 * the climbing ropes back up from the floor below, where a fall from any of them lands a player.
 */

/** Animations (377's names; the same numbers in the 435 cache). */
const Seq = {
    STUMBLE: 764,
    LOW_WALL: 1252,
    LOW_WALL_FAIL: 1106,
    ROPESWING: 751,
    ROPESWING_MISS: 1105,
    ROPE_ANIMATION: 497,
    SPOT_JUMP: 741,
    MONKEYBARS_ON: 742,
    MONKEYBARS_OFF: 743,
    OUT_OF_SIDESTEP: 758,
    OUT_OF_SIDESTEP_LEFT: 759,
    CLIMB: 828,
    HANDHOLDS: { first: 1117, middle: 1118, last: 1120, fall: 1119 },
    HANDHOLDS_REVERSE: { first: 1121, middle: 1122, last: 1124, fall: 1123 },
} as const;
const MONKEYBARS = scriptedStance(745, 744, 745);
const SIDESTEP = scriptedStance(755, 754, 755);
const SIDESTEP_LEFT = scriptedStance(757, 756, 757);
// UNVERIFIED (MT-64), heard in no recording and on no film: handholds_grab_to_second, handholds_off, plank_break, plankwalk by Lost City
// 377 alone.
/** The arena's own sounds (matched byte for byte with Lost City's .synth files). */
const ArenaSound = { PLANKWALK: 2480, PLANK_BREAK: 2479, FALL_LAND: 2455, HANDHOLDS_GRAB: 2450, HANDHOLDS_LOOP: 2459, HANDHOLDS_OFF: 2460 };
/** How far from a rope swing a player may use it (an approach op's reach). */
const ROPESWING_REACH = 10;
/** The hand holds' middle pieces, which say which way a run of them goes. */
const HANDHOLDS_MIDDLE = 3584;
/** Jagex's Knowledge Base, article 1973, 2 November 2006: the only obstacle that asks for a level; the traps ask for theirs. */
// UNVERIFIED (CW-66): the words, which are 2009scape's. A film or recording of someone below 20 at the hand holds would settle them
const HANDHOLDS_LEVEL = 20;
const BROKEN_PLANK = 3576;
// UNVERIFIED (CW-9): how likely each obstacle is to fail (every keepsFooting below) is Lost City 377's, unsourced;
// Lost City 289's chances differ (the rope swing 100/310 there, 225/285 here). OSRS has changed its own since, so only a
// source of 2005-07 would settle it.
/** Every fall in the arena: 5% of hitpoints, and 2. */
const arenaFall = (player: Player): number => Math.floor((player.skills.getLevel('hitpoints') * 5) / 100) + 2;
/** The arena's XP (377's stat_advance, in tenths there). */
const XP = { ropeBalance: 10, ropeswing: 20, pillars: 18, handholds: 22, lowWall: 8, monkeybars: 14, ledge: 16, log: 12, plank: 6 };

/** Loc angles: the direction a loc faces. */
const Angle = { WEST: 0, NORTH: 1, EAST: 2, SOUTH: 3 } as const;

const step = (player: Player, dx: number, dy: number, level = 0) =>
    new Position(player.position.x + dx, player.position.y + dy, player.position.level + level);

/** Down to the floor below: three levels, the same tile but shifted as the script shifts it. */
const dropBelow = (player: Player, dx = 0, dy = 0): void => {
    player.teleport(step(player, dx, dy, -3));
};

const ropeBalance = ({ player, object, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        await walkOverTo(player, new Position(position.x, position.y, position.level));
        const way = object.orientation === Angle.EAST ? -1 : 1;
        player.overrideStance(LOG_BALANCE);
        player.playSound(Sound.TIGHTROPE, 2);
        await walkOver(player, 0, 2 * way);
        if (!keepsFooting(player, 230, 280)) {
            player.overrideStance(null);
            player.playAnimation(Seq.STUMBLE);
            player.face(step(player, 0, -1), false, false, false);
            await pDelay(0);
            dropBelow(player, -way, 0);
            await pDelay(0);
            player.sendMessage('You lost your balance!');
            await walkOver(player, 0, -way);
            hurt(player, arenaFall(player));
            return;
        }
        await walkOver(player, 0, way);
        await pDelay(0);
        player.playSound(Sound.TIGHTROPE, 2);
        await walkOver(player, 0, 2 * way);
        await pDelay(0);
        player.playSound(Sound.TIGHTROPE, 1);
        await walkOver(player, 0, way);
        player.overrideStance(null);
        await walkOver(player, 0, way);
        player.skills.addExp('agility', XP.ropeBalance);
    });

const ropeswing = ({ player, object, position }: ObjectInteractionAction) => {
    // Which side it is swung from, and to: by the way the rope faces
    const ways: Record<number, { dx: number; dy: number; from: [number, number]; direction: number; wrongSide: () => boolean }> = {
        [Angle.WEST]: { dx: 0, dy: -5, from: [0, 2], direction: Glide.SOUTH, wrongSide: () => player.position.y < position.y },
        [Angle.NORTH]: { dx: -5, dy: 0, from: [2, 0], direction: Glide.WEST, wrongSide: () => player.position.x < position.x },
        [Angle.EAST]: { dx: 0, dy: 5, from: [0, -2], direction: Glide.NORTH, wrongSide: () => player.position.y > position.y },
        [Angle.SOUTH]: { dx: 5, dy: 0, from: [-2, 0], direction: Glide.EAST, wrongSide: () => player.position.x > position.x },
    };
    const way = ways[object.orientation & 3];
    // Used from a distance, as 377's approach op is: the rope hangs over the pit, out of reach on foot
    if (Math.max(Math.abs(player.position.x - position.x), Math.abs(player.position.y - position.y)) > ROPESWING_REACH) {
        return;
    }
    if (way.wrongSide()) {
        player.sendMessage("You can't use that rope swing from here.");
        return;
    }
    return onObstacle(player, async () => {
        const start = new Position(position.x + way.from[0], position.y + way.from[1], position.level);
        await pDelay(0);
        await walkOverTo(player, start);
        await pDelay(0);
        if (!keepsFooting(player, 225, 285)) {
            player.playSound(Sound.STUMBLE_LOOP, 6, 10);
            await glide(player, Seq.ROPESWING_MISS, 30, step(player, Math.sign(way.dx), Math.sign(way.dy)), 30, 76, way.direction, 2);
            player.sendMessage('You missed the rope!');
            player.playAnimation(null);
            player.playSound(ArenaSound.FALL_LAND);
            dropBelow(player);
            await pDelay(0);
            hurt(player, arenaFall(player));
            return;
        }
        player.instance.animateGameObject(object, Seq.ROPE_ANIMATION);
        await glide(player, Seq.ROPESWING, 20, step(player, way.dx, way.dy), 45, 70, way.direction, 0);
        player.playSound(Sound.SWING_ACROSS);
        player.skills.addExp('agility', XP.ropeswing);
    });
};

/**
 * A run of seven jumps, onto the first pillar and from pillar top to pillar top to the far side, the way the first is
 * from the player: two, the footing roll, then five more (Lost City 377's agilityarena.rs2; OSRS records seven).
 */
const pillarTops = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const dx = position.x - player.position.x;
        const dy = position.y - player.position.y;
        const direction = dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx < 0 ? Glide.WEST : Glide.EAST;
        const jump = async () => {
            player.playSound(Sound.JUMP_NO_LAND);
            await glide(player, Seq.SPOT_JUMP, 0, step(player, dx, dy), 15, 30, direction, 1);
        };
        await jump();
        await jump();
        if (!keepsFooting(player, 230, 280)) {
            player.playAnimation(Seq.STUMBLE);
            await pDelay(0);
            dropBelow(player, -dy, dx);
            await pDelay(0);
            player.sendMessage('You lost your balance!');
            await walkOver(player, -dy, dx);
            hurt(player, arenaFall(player));
            return;
        }
        for (let left = 0; left < 5; left++) {
            await jump();
        }
        player.skills.addExp('agility', XP.pillars);
    });

/** A wall's hand holds, seven across, the way the middle pieces run. */
const handholds = ({ player, object, position }: ObjectInteractionAction) => {
    if (player.skills.getLevel('agility') < HANDHOLDS_LEVEL) {
        player.sendMessage(`You need an agility of at least ${HANDHOLDS_LEVEL} to get past this obstacle!`);
        return;
    }
    const middleAt = (dx: number, dy: number) =>
        activeWorld.findObjectAtLocation(player, HANDHOLDS_MIDDLE, step(player, dx, dy)).object !== null;
    let dx = 0;
    let dy = 0;
    let direction: number = Glide.WEST;
    let seqs: { first: number; middle: number; last: number; fall: number } = Seq.HANDHOLDS;
    if (middleAt(0, 1)) {
        dy = 1;
    } else if (middleAt(0, -1)) {
        dy = -1;
        seqs = Seq.HANDHOLDS_REVERSE;
    } else if (middleAt(-1, 0)) {
        dx = -1;
        direction = object.orientation === Angle.SOUTH ? Glide.SOUTH : Glide.NORTH;
        seqs = object.orientation === Angle.SOUTH ? Seq.HANDHOLDS : Seq.HANDHOLDS_REVERSE;
    } else if (middleAt(1, 0)) {
        dx = 1;
        direction = object.orientation === Angle.SOUTH ? Glide.SOUTH : Glide.NORTH;
        seqs = object.orientation === Angle.SOUTH ? Seq.HANDHOLDS_REVERSE : Seq.HANDHOLDS;
    } else {
        return;
    }
    return onObstacle(player, async () => {
        await pDelay(0);
        player.playSound(ArenaSound.HANDHOLDS_GRAB);
        player.teleport(new Position(position.x, position.y, position.level));
        await glide(player, seqs.first, 0, step(player, dx, dy), 46, 60, direction, 1);
        if (!keepsFooting(player, 185, 255)) {
            await glide(player, seqs.fall, 0, step(player, dx, dy), 26, 44, direction, 2);
            dropBelow(player);
            player.playAnimation(null);
            player.playSound(ArenaSound.FALL_LAND);
            await pDelay(0);
            player.sendMessage('You missed a hand hold!');
            player.teleport(step(player, -dx, -dy));
            player.playSound(Sound.STUMBLE_LOOP, 5);
            await pDelay(0);
            hurt(player, arenaFall(player));
            return;
        }
        for (let hold = 0; hold < 5; hold++) {
            player.playSound(ArenaSound.HANDHOLDS_LOOP, 1, 5);
            await glide(player, seqs.middle, 0, step(player, dx, dy), 26, 44, direction, 1);
        }
        player.playSound(ArenaSound.HANDHOLDS_OFF);
        await glide(player, seqs.last, 0, step(player, dx, dy), 26, 44, direction, 1);
        player.skills.addExp('agility', XP.handholds);
    });
};

const lowWall = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const dx = Math.sign(position.x - player.position.x);
        const dy = position.x === player.position.x ? Math.sign(position.y - player.position.y) : 0;
        const across = position.x === player.position.x ? 0 : dx;
        const direction = dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : across < 0 ? Glide.WEST : Glide.EAST;
        if (!keepsFooting(player, 240, 290)) {
            await walkOver(player, across, dy);
            player.sendMessage('You stumbled!');
            player.playAnimation(Seq.LOW_WALL_FAIL);
            await pDelay(2);
            await walkOver(player, -across, -dy);
            return;
        }
        player.playSound(Sound.CLIMB_WALL, 1, 40);
        await glide(player, Seq.LOW_WALL, 0, step(player, 3 * across, 3 * dy), 0, 144, direction, 4);
        player.skills.addExp('agility', XP.lowWall);
    });

const monkeybars = ({ player, object, position }: ObjectInteractionAction) => {
    const ways: Record<number, { dx: number; dy: number; from: [number, number] }> = {
        [Angle.WEST]: { dx: 0, dy: -1, from: [1, 0] },
        [Angle.EAST]: { dx: 0, dy: 1, from: [1, 0] },
        [Angle.NORTH]: { dx: -1, dy: 0, from: [0, 1] },
        [Angle.SOUTH]: { dx: 1, dy: 0, from: [0, 1] },
    };
    const { dx, dy, from } = ways[object.orientation & 3];
    return onObstacle(player, async () => {
        await pDelay(0);
        player.teleport(new Position(position.x + from[0], position.y + from[1], position.level));
        player.face(step(player, 3 * dx, 3 * dy), false, false, false);
        await pDelay(1);
        player.overrideStance(MONKEYBARS);
        player.playAnimation(Seq.MONKEYBARS_ON);
        player.playSound(Sound.MONKEYBARS_ON);
        await pDelay(0);
        player.playSound(Sound.MONKEYBARS_LOOP, 6);
        await walkOver(player, 2 * dx, 2 * dy);
        if (!keepsFooting(player, 235, 275)) {
            player.overrideStance(null);
            player.playAnimation(Seq.MONKEYBARS_OFF);
            player.playSound(Sound.MONKEYBARS_OFF);
            await pDelay(0);
            player.playSound(Sound.STUMBLE_LOOP, 10);
            player.sendMessage('You missed a hand hold!');
            await pDelay(0);
            dropBelow(player);
            await pDelay(0);
            await walkOver(player, 0, -dy);
            hurt(player, arenaFall(player));
            return;
        }
        await walkOver(player, dx, dy);
        await pDelay(0);
        player.playSound(Sound.MONKEYBARS_LOOP, 4, 10);
        await walkOver(player, 2 * dx, 2 * dy);
        await pDelay(0);
        player.playSound(Sound.MONKEYBARS_LOOP, 3, 5);
        await walkOver(player, 2 * dx, 2 * dy);
        player.overrideStance(null);
        player.playAnimation(Seq.MONKEYBARS_OFF);
        player.playSound(Sound.MONKEYBARS_OFF);
        await pDelay(0);
        player.teleport(step(player, dx, dy));
        player.skills.addExp('agility', XP.monkeybars);
    });
};

const ledge = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const east = player.position.x < position.x;
        const way = east ? 1 : -1;
        player.overrideStance(east ? SIDESTEP : SIDESTEP_LEFT);
        player.playSound(Sound.BALANCING_LEDGE, 3, 10);
        await walkOver(player, 3 * way, 0);
        await pDelay(0);
        player.playSound(Sound.BALANCING_LEDGE, 2);
        await walkOver(player, 2 * way, 0);
        await pDelay(0);
        player.playSound(Sound.BALANCING_LEDGE, 2);
        await walkOver(player, 2 * way, 0);
        player.playAnimation({ id: east ? Seq.OUT_OF_SIDESTEP : Seq.OUT_OF_SIDESTEP_LEFT, delay: 20 });
        await pDelay(0);
        player.overrideStance(null);
        player.skills.addExp('agility', XP.ledge);
    });

const log = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const { x, y } = player.position;
        const dy = y > position.y ? -1 : y < position.y ? 1 : 0;
        const dx = dy !== 0 ? 0 : x > position.x ? -1 : x < position.x ? 1 : 0;
        player.overrideStance(LOG_BALANCE);
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, 2 * dx, 2 * dy);
        if (!keepsFooting(player, 230, 280)) {
            player.overrideStance(null);
            player.playAnimation(Seq.STUMBLE);
            await pDelay(0);
            dropBelow(player, -dy, dx);
            await pDelay(0);
            player.sendMessage('You lost your balance!');
            await walkOver(player, -dx, -dy);
            hurt(player, arenaFall(player));
            return;
        }
        await walkOver(player, dx, dy);
        await pDelay(0);
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, 2 * dx, 2 * dy);
        await pDelay(0);
        player.playSound(Sound.LOG_BALANCE, 1);
        await walkOver(player, dx, dy);
        player.overrideStance(null);
        await walkOver(player, dx, dy);
        player.skills.addExp('agility', XP.log);
    });

/** A plank bridge: across, unless the plank two on is a broken one (the clerk changes them every 100 ticks). */
const plank = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const way = player.position.x < position.x ? 1 : -1;
        player.playSound(ArenaSound.PLANKWALK, 2, 10);
        await walkOver(player, 2 * way, 0);
        if (activeWorld.findObjectAtLocation(player, BROKEN_PLANK, player.position).object) {
            player.playAnimation(768);
            player.playSound(ArenaSound.PLANK_BREAK);
            player.playSound(Sound.STUMBLE_LOOP, 10);
            await pDelay(0);
            dropBelow(player);
            player.playSound(ArenaSound.FALL_LAND);
            await pDelay(0);
            player.sendMessage('You stepped on a broken piece of plank!');
            player.teleport(step(player, -way, 0));
            await pDelay(0);
            hurt(player, arenaFall(player));
            return;
        }
        player.playSound(ArenaSound.PLANKWALK, 4, 10);
        await walkOver(player, 5 * way, 0);
        player.skills.addExp('agility', XP.plank);
    });

/** The climbing ropes up from the floor below, back onto the platforms. */
const climbingRope = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        player.playAnimation(Seq.CLIMB);
        await pDelay(0);
        player.teleport(new Position(position.x, position.y, position.level + 3));
    });

const hook = (objectIds: string[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_brimhaven_arena_obstacles',
    hooks: [
        hook(['rs:object/3551'], 'walk-on', ropeBalance),
        { ...hook(['rs:object/3566'], 'swing-on', ropeswing), walkTo: false },
        hook(['rs:object/3578'], 'jump-on', pillarTops),
        hook(['rs:object/3583'], 'climb-across', handholds),
        hook(['rs:object/3565'], 'climb-over', lowWall),
        hook(['rs:object/3564'], 'swing-across', monkeybars),
        hook(['rs:object/3559', 'rs:object/3561'], 'walk-across', ledge),
        hook(['rs:object/3553', 'rs:object/3555', 'rs:object/3557'], 'walk-on', log),
        hook(['rs:object/3570', 'rs:object/3571', 'rs:object/3572'], 'walk-on', plank),
        hook(['rs:object/3610'], 'climb', climbingRope),
    ],
};
