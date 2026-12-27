import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { putOut } from '@plugins/items/light-sources';
import { QUEST_ID as PRIEST_IN_PERIL } from '@plugins/quests/priest-in-peril/stages';
import { lightChanged } from '@plugins/world/darkness/darkness';
import type { LandscapeObject } from '@runejs/filestore';
import {
    CLIMBING,
    Glide,
    LOG_BALANCE,
    Sound,
    fallDamage,
    hurt as hurtBy,
    keepsFooting,
    onObstacle,
    pDelay,
    stumbleAndFall,
    tick,
    walkOver,
    walkOverTo,
} from './obstacles';
import {
    type Leap,
    Seq,
    ShortcutSound,
    type Slip,
    WATERSPLASH,
    crossLog,
    directionOf,
    hasAgility,
    hopStones,
    hurt,
    jumpOver,
    leapToStone,
    runAndLeap,
    squeezeCrevice,
    squeezePipe,
    squeezeRailing,
    towards,
    walkUpTo,
} from './shortcut-moves';

/**
 * The agility shortcuts of 2005 and 2006 that OSRS was recorded using (rune-js-research, research/MOVEMENT.md, the
 * timelines in research/captures/agility_uses.txt), on the 435 cache's ids at the tiles where the 2006 map has them.
 * Levels and XP are the OSRS wiki's 'Shortcuts'. A shortcut is used either way; where only one way was recorded the
 * other mirrors it. The unrecorded ones are in shortcuts-2005-wiki.plugin.ts.
 */

/** A fence run up to and jumped, from either side: from the one the player is nearer to taking off at, from the first where he stands between. */
interface Fence {
    level: number;
    leaps: [Leap, Leap];
}

const ground = (x: number, y: number): Position => new Position(x, y, 0);

/** Varrock's south fence (3240,3335), as OSRS records it southwards (349 t1616, 1757 t8270) and northwards (349 t1937). */
const VARROCK_FENCE: Fence = {
    level: 13,
    leaps: [
        { runsFrom: ground(3240, 3338), takesOffAt: ground(3240, 3336), lands: ground(3240, 3334) },
        { runsFrom: ground(3240, 3331), takesOffAt: ground(3240, 3333), lands: ground(3240, 3335) },
    ],
};
/** Burgh de Rott's (3474,3221), westwards (seven times in 3062 and 3063) and eastwards (1846 t5899). */
const BURGH_FENCE: Fence = {
    level: 25,
    leaps: [
        { runsFrom: ground(3477, 3221), takesOffAt: ground(3475, 3221), lands: ground(3473, 3221) },
        { runsFrom: ground(3471, 3221), takesOffAt: ground(3473, 3221), lands: ground(3475, 3221) },
    ],
};

const jumpFence =
    ({ level, leaps: [one, other] }: Fence) =>
    ({ player }: ObjectInteractionAction) => {
        if (!hasAgility(player, level)) {
            return;
        }
        const from = ({ takesOffAt }: Leap): number => player.position.distanceBetween(takesOffAt);
        return onObstacle(player, () => runAndLeap(player, from(one) <= from(other) ? one : other));
    };

/**
 * A strange floor's trap: how often it catches a jumper, and what it costs. Caught is seen once (OSRS 1862 t14754, the Fremennik one): the
 * line, the spikes and their sound as the player jumps, the hurt and the XP the tick after, as if they had cleared it.
 */
interface Trap {
    low: number;
    high: number;
    hurts: [number, number];
}

/** 81 in 2006 (Jagex's Knowledge Base, Oct 2006; OSRS lowered it in 2024). */
const FREMENNIK_FLOOR = { level: 81, xp: 5 };
/** The Fremennik floor's, by the OSRS wiki's chart (research NS-52). */
// UNVERIFIED (CW-56): that it hurts from 0 to 6 is 2009scape's; the one recorded hurts 6, and the OSRS wiki says no more than "a few points
// of damage". More recordings of one caught would settle it.
const FREMENNIK_TRAP: Trap = { low: 1, high: 254, hurts: [0, 6] };
/** Taverley's, by the OSRS wiki's chart. */
// UNVERIFIED (CW-2): the hurt, which is the Trollheim scrambles' 1 to 4, and that one caught is paid, as at the Fremennik one. A
// recording or video of a slip on Taverley's floor would settle it.
const TAVERLEY_TRAP: Trap = { low: 0, high: 220, hurts: [1, 4] };
/** agilityarena_floorspikes_up and its sound: the Arena's spikes, which both floors are. */
const SPIKES_UP = { animation: 1111, sound: 1383 };

const springs = (player: Player, floor: LandscapeObject): void => {
    player.sendMessage('You trigger the trap as you jump over it.');
    player.instance.animateGameObject(floor, SPIKES_UP.animation);
    player.playSound(SPIKES_UP.sound);
};

/** The Fremennik dungeon's strange floor (81), leapt from beside it, and its trap. */
const fremennikFloor = ({ player, object, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, FREMENNIK_FLOOR.level)) {
        return;
    }
    return onObstacle(player, async () => {
        const caught = !keepsFooting(player, FREMENNIK_TRAP.low, FREMENNIK_TRAP.high);
        await jumpOver(player, towards(player.position, position), () => caught && springs(player, object));
        if (caught) {
            hurt(player, FREMENNIK_TRAP.hurts);
        }
        player.skills.addExp('agility', FREMENNIK_FLOOR.xp);
    });
};

/**
 * Taverley Dungeon's strange floor (80, Jagex's Knowledge Base of Oct 2006), as OSRS records it westwards (358 t1388, 1702 t910, 3250 t2707):
 * from two tiles off the player steps back to a third, runs up to the floor's edge and leaps three tiles, with the line and the XP as they
 * jump. Eastwards is its mirror.
 */
const TAVERLEY_FLOOR = { x: 2879, y: 9813, level: 80, xp: 12.5 };
const taverleyFloor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!hasAgility(player, TAVERLEY_FLOOR.level)) {
        return;
    }
    const side = player.position.x < TAVERLEY_FLOOR.x ? -1 : 1;
    const off = (tiles: number): Position => new Position(TAVERLEY_FLOOR.x + side * tiles, TAVERLEY_FLOOR.y, 0);
    if (!(await walkUpTo(player, off(2)))) {
        return;
    }
    return onObstacle(player, async () => {
        const caught = !keepsFooting(player, TAVERLEY_TRAP.low, TAVERLEY_TRAP.high);
        await runAndLeap(player, { runsFrom: off(3), takesOffAt: off(1), lands: off(-2) }, () => {
            if (caught) {
                springs(player, object);
                return;
            }
            player.sendMessage('You make the jump easily.');
            player.skills.addExp('agility', TAVERLEY_FLOOR.xp);
        });
        if (caught) {
            hurt(player, TAVERLEY_TRAP.hurts);
            player.skills.addExp('agility', TAVERLEY_FLOOR.xp);
        }
    });
};

/**
 * The dungeon pipes (Edgeville 51, Taverley 70): through in two squeezes of three tiles each, ten XP at the end. A player who
 * gets stuck still comes through and is paid, hurt as they come out (recorded in Taverley's, cap1437 t146, and in Edgeville's,
 * cap95 t5814 for 6 and cap550 t29615 for 5), though never at six hitpoints or fewer (the OSRS wiki).
 */
// UNVERIFIED (CW-33): the odds of sticking are OSRS's (Jagex's, by its wiki's charts), as are Cairn Isle's below. That either
// could fail in 2006 is not shown: a page or video of that year with a failure would settle it.
const PIPE_STUCK: [number, number] = [1, 6];
const pipe =
    (needed: number) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!hasAgility(player, needed)) {
            return;
        }
        return onObstacle(player, async () => {
            const [dx, dy] = towards(player.position, position);
            await squeezePipe(player, dx, dy, [3, 3]);
            if (!keepsFooting(player, 0, 254)) {
                player.sendMessage('You get stuck...and have to force yourself through the pipe.');
                if (player.skills.getLevel('hitpoints') > PIPE_STUCK[1]) {
                    hurtBy(player, randomBetween(...PIPE_STUCK));
                }
            }
            player.skills.addExp('agility', 10);
        });
    };

/**
 * The Gnome Stronghold's rocks (37), from the only tiles beside them. Up: a step onto the rock, a scramble to the ledge and a climb of four
 * tiles (OSRS 1149 t8619 to t8629, twice more in it, and 358 t2944). Down: four tiles in a climber's gait, a step along the ledge, and over
 * the lower rock (358 t3401 to t3410).
 */
const GNOME_ROCK = { x: 2487, y: 3515 };
const gnomeRocks = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 37)) {
        return;
    }
    const down = async (): Promise<void> => {
        await pDelay(1);
        player.overrideStance(CLIMBING);
        player.playSound(Sound.CLIMBING_LOOP, 5);
        await walkOver(player, 0, -4);
        player.overrideStance(null);
        await walkOver(player, -1, -1);
        await pDelay(0);
        player.overrideStance(CLIMBING);
        player.playSound(Sound.CLIMBING_LOOP, 2);
        await walkOver(player, -1, -1);
        player.overrideStance(null);
        await walkOver(player, -1, -1);
    };
    const climbs = (dx: number, dy: number, from: number, cycles: number, loops: number): void => {
        const { x, y, level } = player.position;
        player.playAnimation(Seq.CLIMB_ROCKS);
        player.playSound(Sound.CLIMBING_LOOP, loops, 10);
        player.exactMove(new Position(x + dx, y + dy, level), cycles, directionOf(0, 1), false, from);
    };
    const up = async (): Promise<void> => {
        // Without it they would come up a tile to the west, behind the wall, where no way leads out
        await walkOverTo(player, new Position(GNOME_ROCK.x, GNOME_ROCK.y, player.position.level));
        await pDelay(1);
        climbs(1, 1, 20, 60, 2);
        await pDelay(3);
        await walkOver(player, 1, 1);
        await pDelay(0);
        climbs(0, 4, 0, 120, 5);
    };
    return onObstacle(player, position.y === GNOME_ROCK.y ? up : down);
};

/** Trollheim's easy scramble (41): three tiles across the rocks in one climb, done and paid four ticks later (recorded). */
const trollheimRocks = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 41)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x > position.x ? -1 : 1;
        const { x, y, level: z } = player.position;
        player.playAnimation({ id: Seq.CLIMB_ROCKS, delay: 10 });
        player.playSound(Sound.CLIMBING_LOOP, 4, 10);
        player.exactMove(new Position(x + 3 * way, y, z), 120, directionOf(way, 0));
        await pDelay(3);
        // 8 XP as it ends (cap1461 t135, cap1463 t3610, ordinary worlds)
        player.skills.addExp('agility', 8);
    });
};

/**
 * Trollheim's very easy rocks (3803, 3804; 15, 1 XP; Jagex's Knowledge Base of Oct 2006), as OSRS records the climb
 * (cap1461 t108, cap1463 t3601, west-bound): two ticks after arriving, two tiles across in the climb down (740),
 * facing back the way they came, the XP that tick, and the climb ended two ticks on. The fall: Lost City's rate and
 * refusal, and the recorded rock fall (739 and two tiles back, stumble_loop; two ticks later the line and the hurt,
 * 5% of hitpoints and one; research NS-49).
 */
// UNVERIFIED (CW-38): the pair at 2887,3661 lies side by side and is climbed north and south (OSRS's routes, the Shortest Path
// data); how that climb looks is taken from the recorded pair. A recording of it would settle it.
const NORTH_AND_SOUTH_Y = 3661;
const TROLLHEIM_VERY_EASY = 15;
const veryEasyRocks = ({ player, position }: ObjectInteractionAction) => {
    if (player.skills.getLevel('agility') < TROLLHEIM_VERY_EASY) {
        player.sendMessage(`You need an Agility level of at least ${TROLLHEIM_VERY_EASY} to attempt this.`);
        return;
    }
    return onObstacle(player, async () => {
        const [dx, dy] =
            position.y === NORTH_AND_SOUTH_Y ? [0, player.position.y > position.y ? -1 : 1] : [player.position.x > position.x ? -1 : 1, 0];
        // Climbing down backwards: facing east going west, as recorded
        const facing = directionOf(-dx, -dy);
        await pDelay(1);
        const { x, y, level } = player.position;
        if (!keepsFooting(player, 125, 250)) {
            player.playSound(Sound.STUMBLE_LOOP, 10);
            player.playAnimation(Seq.CLIMB_FALL);
            player.exactMove(new Position(x - 2 * dx, y - 2 * dy, level), 50, facing);
            await pDelay(1);
            player.playAnimation(-1);
            player.sendMessage('You fall and hurt yourself.');
            hurtBy(player, Math.floor(player.skills.getLevel('hitpoints') * 0.05) + 1);
            return;
        }
        player.playAnimation({ id: Seq.CLIMB_DOWN_ROCKS, delay: 15 });
        player.exactMove(new Position(x + 2 * dx, y + 2 * dy, level), 50, facing);
        player.skills.addExp('agility', 1);
        await pDelay(1);
        player.playAnimation(-1);
    });
};

/**
 * The Lumbridge Swamp Caves' stepping stones (1), as recorded (cap3308 t147-153): a mighty leap onto the stone, and
 * four ticks later another off it, two tiles each, 3 XP with the second. Or the slip, at Mod Ash's rate (research
 * NS-53) and as recorded (cap1441 t34-43): four ticks after the first leap "You slip over on the slimy stone.", the
 * fall (764) and stumble_loop; off the stone sideways into the water the next tick (a tile, the splash, the swimming gait,
 * pool_plop); out on the far side two
 * ticks later; "You scramble out of the muddy water." and 1 XP two ticks after that. A slip also puts out the
 * player's light (Mod Ash).
 */
const SWAMP_SWIM = scriptedStance(765, 765, 765);
/** The open water beside each stone: south of the recorded one, east of the other (from 3221, 9556 to 3221, 9552), whose west is rock. */
const SWAMP_WATER: Record<number, [dx: number, dy: number]> = { 5948: [0, -1], 5949: [1, 0] };
const swampStone = async ({ player, object, position }: ObjectInteractionAction) => {
    // From the tile two before the stone on the player's side of it, along the line they come from
    const alongX = Math.abs(player.position.x - position.x) > Math.abs(player.position.y - position.y);
    const [dx, dy] = alongX ? [Math.sign(position.x - player.position.x), 0] : [0, Math.sign(position.y - player.position.y)];
    const launch = new Position(position.x - 2 * dx, position.y - 2 * dy, position.level);
    if (!(await walkUpTo(player, launch))) {
        return;
    }
    await tick();
    return onObstacle(player, async () => {
        const leap = () => {
            player.playAnimation({ id: Seq.STONE_LEAP, delay: 30 });
            player.playSound(ShortcutSound.JUMP, 1, 35);
            const { x, y, level: z } = player.position;
            player.exactMove(new Position(x + 2 * dx, y + 2 * dy, z), 70, directionOf(dx, dy), false, 58);
        };
        player.sendMessage('You leap across with a mighty leap!');
        leap();
        await pDelay(3);
        if (!keepsFooting(player, 51, 252)) {
            player.sendMessage('You slip over on the slimy stone.');
            player.playAnimation(Seq.STUMBLE);
            player.playSound(Sound.STUMBLE_LOOP, 7);
            await tick();
            const [sideX, sideY] = SWAMP_WATER[object.objectId];
            const water = new Position(position.x + sideX, position.y + sideY, position.level);
            player.exactMove(water, 5, directionOf(dx, dy), false, 0);
            player.instance.playGraphic(water, WATERSPLASH, 0, 1);
            player.overrideStance(SWAMP_SWIM);
            player.playSound(Sound.POOL_PLOP);
            putOut(player, ({ doused }) => doused);
            lightChanged(player);
            await pDelay(1);
            await walkOver(player, 2 * dx - sideX, 2 * dy - sideY, 'run');
            player.overrideStance(null);
            await tick();
            player.sendMessage('You scramble out of the muddy water.');
            player.skills.addExp('agility', 1);
            return;
        }
        leap();
        player.skills.addExp('agility', 3);
        await tick();
    });
};

/**
 * Brimhaven Dungeon's pipe (22, 8.5 XP; the dated list and 2009scape): as recorded both ways (cap90 t5807, t5845):
 * a three-tile squeeze (749, 30 to 126 cycles), squeeze_in four ticks on, two tiles on the next tick, the second
 * squeeze the tick after, and squeeze_in with the XP four ticks later. North from 2698,9492 two ticks after arriving,
 * south from 2698,9500 one tick after. The refusal's words have no source; the shortcuts' own line is used.
 */
const brimhavenPipe = ({ player }: ObjectInteractionAction) => {
    if (!hasAgility(player, 22)) {
        return;
    }
    const north = player.position.y < 9495;
    const way = north ? 1 : -1;
    const direction = north ? Glide.NORTH : Glide.SOUTH;
    const squeeze = () => {
        const { x, y, level } = player.position;
        player.playAnimation({ id: Seq.PIPE, delay: 30 });
        player.exactMove(new Position(x, y + 3 * way, level), 126, direction, false, 30);
    };
    return onObstacle(player, async () => {
        await (north ? pDelay(1) : pDelay(0));
        squeeze();
        await pDelay(3);
        player.playSound(Sound.SQUEEZE_IN);
        await tick();
        const { x, y, level } = player.position;
        player.teleport(new Position(x, y + 2 * way, level));
        await tick();
        squeeze();
        await pDelay(3);
        player.playSound(Sound.SQUEEZE_IN);
        player.skills.addExp('agility', 8.5);
    });
};

/** Brimhaven dungeon's stepping stones (12): five jumps a tick each along the stones, 7.5 XP the tick after. */
const BRIMHAVEN_STONES = [
    [2649, 9561],
    [2648, 9560],
    [2647, 9559],
    [2647, 9558],
    [2647, 9557],
].map(([x, y]) => new Position(x, y, 0));
const brimhavenStones = ({ player }: ObjectInteractionAction) => {
    // From the north end down the recorded path, or back up it from the south, which asks no level (Lost City 289's
    // karam_dungeon_stone2)
    const south = player.position.y > 9559;
    if (south && !hasAgility(player, 12)) {
        return;
    }
    const path = south
        ? BRIMHAVEN_STONES
        : [...BRIMHAVEN_STONES]
              .reverse()
              .slice(1)
              .concat([new Position(2649, 9562, 0)]);
    return onObstacle(player, async () => {
        await pDelay(1);
        player.sendMessage('You carefully start crossing the stepping stones...');
        await hopStones(player, path.slice(0, 3));
        // UNVERIFIED (CW-17): the fall is Lost City 289's (karam_dungeon.rs2), odds and all. A recording of one would settle it
        if (!keepsFooting(player, 210, 275)) {
            const { x, y, level } = player.position;
            const ashore = new Position(2648, south ? 9562 : 9557, 0);
            const line = '...You lose your footing and fall into the lava.';
            await stumbleAndFall(player, new Position(x, y + (south ? 1 : -1), level), ashore, fallDamage(player, 0.1), line, Sound.SIZZLE);
            return;
        }
        await hopStones(player, path.slice(3));
        player.sendMessage('...You safely cross to the other side.');
        player.skills.addExp('agility', 7.5);
    });
};

/** The log's end to the west, crossed eastwards, and the end the player is put out at after a fall from either. */
const BRIMHAVEN_LOG = { west: 5088, east: 5090, ashore: { west: new Position(2681, 9507, 0), east: new Position(2688, 9508, 0) } };
const BRIMHAVEN_LOG_LEVEL = 30;
/**
 * Brimhaven Dungeon's log over the lava, to the red dragons (30, 10 XP; the OSRS wiki). Going back west asks no level, there
 * and in Lost City 289's karam_dungeon.rs2, whose lines, gait and sounds these are; OSRS's landings (the Shortest Path data).
 */
// UNVERIFIED (CW-62): the way over and the fall are Lost City 289's, odds and all; the wait before it is the recorded logs'. A
// recording of one crossing and one fall would settle it.
const brimhavenLog = ({ player, object, position }: ObjectInteractionAction) => {
    const eastwards = object.objectId === BRIMHAVEN_LOG.west;
    if (eastwards && player.skills.getLevel('agility') < BRIMHAVEN_LOG_LEVEL) {
        player.sendMessage(`You need an Agility level of ${BRIMHAVEN_LOG_LEVEL} to cross the log.`, true);
        return;
    }
    const way = eastwards ? 1 : -1;
    return onObstacle(player, async () => {
        await walkOverTo(player, new Position(position.x - way, position.y, position.level));
        await pDelay(1);
        player.sendMessage('You walk carefully across the slippery log...');
        player.overrideStance(LOG_BALANCE);
        await walkOver(player, way, 0);
        player.playSound(Sound.LOG_BALANCE, 4);
        await walkOver(player, way, 0);
        if (!keepsFooting(player, 210, 275)) {
            const { x, y, level } = player.position;
            const ashore = eastwards ? BRIMHAVEN_LOG.ashore.west : BRIMHAVEN_LOG.ashore.east;
            const line = '...You lose your footing and fall into the lava.';
            await stumbleAndFall(player, new Position(x, y + way, level), ashore, fallDamage(player, 0.1), line, Sound.SIZZLE);
            player.overrideStance(null);
            return;
        }
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, 2 * way, 0);
        player.sendMessage('...You make it safely to the other side.');
        await walkOver(player, way, 0);
        player.overrideStance(null);
        player.skills.addExp('agility', 10);
    });
};

/**
 * The stepping stones between Draynor Manor and the Champions' Guild (31): a click and a leap for each of the four, 3 XP a
 * stone, as recorded both ways (r230 #355 t7320-7334, t7354-7369, May 2025). OSRS cut them to one stone in April 2026, and
 * since August 2017 walks the player off the last; in 2006 they walked off themselves.
 */
// UNVERIFIED (CW-16): these stones never fail. The OSRS wiki has a fall (1 XP, out on the far side, some damage); its odds,
// its look and the damage are not known. A recording of one would settle it.
const championsStone = async ({ player, position }: ObjectInteractionAction) => {
    if (player.position.equals(position)) {
        player.sendMessage("You're already standing there.");
        return;
    }
    if (!hasAgility(player, 31)) {
        return;
    }
    return onObstacle(player, async () => {
        await leapToStone(player, position, { animation: 19, sound: 59, start: 47, end: 59 });
        player.sendMessage('You manage to make the jump.');
        player.skills.addExp('agility', 3);
    });
};

// UNVERIFIED (CW-17): what a fall looks like, and where the river takes a player, is Lost City 377's for Shilo Village's log,
// ashore on the side they were going to. The odds (Jagex's) and the 2 XP are the OSRS wiki's, as is East Ardougne's hurt; the
// other's is Shilo Village's. A recording of a fall off either would settle it.
const at = (x: number, y: number): Position => new Position(x, y, 0);
const ARDOUGNE_LOG: Slip = {
    low: 90,
    high: 250,
    river: east => ({
        into: at(2600, 3335),
        flow: [0, -2],
        turn: at(east ? 2601 : 2600, 3330),
        edge: at(east ? 2602 : 2599, 3330),
        bank: at(east ? 2603 : 2598, 3330),
    }),
    xp: 2,
    damage: () => randomBetween(2, 6),
};
const SINCLAIR_LOG: Slip = {
    low: 140,
    high: 255,
    river: north => ({
        into: at(2723, 3594),
        flow: [2, 0],
        turn: at(2727, north ? 3595 : 3592),
        edge: at(2727, north ? 3596 : 3591),
        bank: at(2727, north ? 3597 : 3590),
    }),
    xp: 2,
    damage: player => fallDamage(player, 0.06),
};
/** East Ardougne's log (33) and the one north of the Sinclair Mansion into the Fremennik Province (48): 4 XP. */
const log =
    (needed: number, along: 'x' | 'y', slip: Slip) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!hasAgility(player, needed)) {
            return;
        }
        const way = player.position[along] < position[along] ? 4 : -4;
        return onObstacle(player, () => crossLog(player, along === 'x' ? way : 0, along === 'y' ? way : 0, 4, slip));
    };

/**
 * The Slayer Tower's spiked chains, the medium one (61) by the entrance and the advanced (71) above: up or down a
 * floor the tick after reaching for them.
 */
const chain =
    (up: boolean) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!hasAgility(player, position.x === 3447 ? 71 : 61)) {
            return;
        }
        // The reach (828) either way, a tick, the floor and 3 XP (cap1044, cap4101, ordinary worlds)
        return onObstacle(player, async () => {
            player.playAnimation(Seq.CLIMB_UP);
            await tick();
            const { x, y, level: z } = player.position;
            player.teleport(new Position(x, y, z + (up ? 1 : -1)));
            player.skills.addExp('agility', 3);
        });
    };

/** The Fremennik Slayer Dungeon's crevice (62, Jagex's Knowledge Base of Oct 2006): in, four tiles through, out. */
const crevice = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 62)) {
        return;
    }
    return onObstacle(player, async () => {
        const [dx, dy] = towards(player.position, position);
        await squeezeCrevice(player, dx, dy, 6);
    });
};

/**
 * Cairn Isle's rock slide (15): four tiles in the climbing gait. A fall halfway slides the player back where they started,
 * hurt twice by the same amount, and pays nothing (recorded, cap73 t2811 to t2817). The cry is Lost City's: no recording shows what
 * players are made to say.
 */
const rockSlide = ({ player }: ObjectInteractionAction) => {
    if (!hasAgility(player, 15)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x > 2792 ? -1 : 1;
        player.overrideStance(CLIMBING);
        await walkOver(player, 2 * way, 0);
        if (!keepsFooting(player, 170, 253)) {
            // In the tick after the second step (cap73 t2814 and t2815)
            const { x, y, level } = player.position;
            player.playSound(Sound.STUMBLE_LOOP, 10);
            player.playAnimation(Seq.CLIMB_FALL);
            player.exactMove(new Position(x - 2 * way, y, level), 50, directionOf(way, 0));
            await pDelay(1);
            player.playAnimation(-1);
            player.overrideStance(null);
            player.sendMessage('You fall and hurt yourself.');
            player.forceChat('Ouch');
            const damage = Math.floor(player.skills.getLevel('hitpoints') * 0.05) + 1;
            hurtBy(player, damage);
            hurtBy(player, damage);
            return;
        }
        await walkOver(player, 2 * way, 0);
        player.overrideStance(null);
        // XP as the gait ends (recorded, cap1102 t15928, cap75 t4761); the amount is Lost City 377's
        player.skills.addExp('agility', 1);
    });
};

/**
 * The Salve's shortcut into Morytania (65): through the north railing, over the rocks and through the south railing.
 * A railing is a tile's squeeze; the rocks are three climbs a tick up (1148), or a walk down in the climbing gait.
 */
const SALVE = { level: 65, northRailingY: 3484, southRailing: new Position(3424, 3476, 0) };
const salveNorthRailing = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, SALVE.level)) {
        return;
    }
    const to = new Position(position.x, player.position.y >= SALVE.northRailingY ? position.y - 1 : position.y, position.level);
    return onObstacle(player, () => squeezeRailing(player, to));
};
/**
 * The way in starts at the south railing and asks for Priest in Peril: "you will still need to complete the Priest in Peril quest to
 * access Morytania initially" (Jagex's news post of 6 September 2005); "Can be used after completing the Priest in Peril quest"
 * (tip.it's Agility page, 3 October 2006). The way out does not: whoever is there got there.
 *
 * UNVERIFIED (CQ-81): the refusal's words, 2009scape's, and that the way out is open to everybody. A film of 2005 to 2007 of
 * somebody refused, or of somebody going west, would settle it.
 */
const salveSouthRailing = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.x < position.x && !player.hasQuestRequirement(PRIEST_IN_PERIL)) {
        player.sendMessage('You need to have completed Priest in Peril in order to do this.');
        return;
    }
    if (!hasAgility(player, SALVE.level)) {
        return;
    }
    const to = player.position.x >= position.x ? new Position(position.x - 1, position.y, 0) : position;
    return onObstacle(player, () => squeezeRailing(player, to));
};
const SALVE_CLIMB = [
    [3425, 3476],
    [3426, 3476],
    [3427, 3477],
].map(([x, y]) => new Position(x, y, 0));
const salveRocksUp = ({ player }: ObjectInteractionAction) => {
    if (!hasAgility(player, SALVE.level)) {
        return;
    }
    return onObstacle(player, async () => {
        for (const step of SALVE_CLIMB) {
            const [dx, dy] = towards(player.position, step);
            player.playAnimation({ id: Seq.CLIMB_ROCKS, delay: 5 });
            player.playSound(Sound.CLIMBING_LOOP, 1, 5);
            player.exactMove(step, 40, directionOf(dx, dy));
            await tick();
        }
    });
};
const salveRocksDown = ({ player }: ObjectInteractionAction) => {
    if (!hasAgility(player, SALVE.level)) {
        return;
    }
    return onObstacle(player, async () => {
        player.overrideStance(CLIMBING);
        player.playSound(Sound.CLIMBING_LOOP, 5);
        for (const step of [new Position(3426, 3477, 0), new Position(3425, 3476, 0), SALVE.southRailing]) {
            if (!player.position.equals(step)) {
                await walkOverTo(player, step);
            }
        }
        player.overrideStance(null);
    });
};

/** The way up's is on film (15 April 2007, YouTube CPmoRiTbTy4 at 1:32); the way down's follows it, as 2009scape also has it. */
const weatheredWallRefusal = (way: 'up' | 'down'): string => `You need an agility level of at least 58 to climb ${way} this wall.`;

/** Port Phasmatys' weathered wall by the Ectopool (58), down off it: 2586, then a level lower a tile east, 2588. */
const downWeatheredWall = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 58, weatheredWallRefusal('down'))) {
        return;
    }
    return onObstacle(player, async () => {
        await tick();
        player.playAnimation(Seq.WALL_JUMP_DOWN);
        player.playSound(ShortcutSound.WALL_JUMP);
        await tick();
        player.teleport(new Position(position.x + 1, position.y, position.level - 1));
        player.playAnimation(Seq.WALL_LAND);
    });
};

/** And back up: on top of it three ticks after the player gets there, with the jump and its sound (OSRS 377 t1011 to t1014). */
const upWeatheredWall = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 58, weatheredWallRefusal('up'))) {
        return;
    }
    return onObstacle(player, async () => {
        await pDelay(1);
        player.teleport(new Position(position.x, position.y, position.level + 1));
        player.playAnimation(Seq.WALL_JUMP_UP);
        player.playSound(ShortcutSound.WALL_JUMP_UP);
    });
};

const hook = (objectIds: string[], options: string, handler: (action: ObjectInteractionAction) => unknown, walkTo = true) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_shortcuts_2005',
    hooks: [
        hook(['rs:object/9300'], 'jump-over', jumpFence(VARROCK_FENCE)),
        hook(['rs:object/12776'], 'jump-over', jumpFence(BURGH_FENCE)),
        hook(['rs:object/9326'], 'jump-over', fremennikFloor),
        hook(['rs:object/9294'], 'jump-over', taverleyFloor, false),
        hook(['rs:object/9295'], 'squeeze-through', pipe(51)),
        hook(['rs:object/9293'], 'squeeze-through', pipe(70)),
        hook(['rs:object/9316', 'rs:object/9317'], 'climb', gnomeRocks),
        hook(['rs:object/9303'], 'climb', trollheimRocks),
        hook(['rs:object/5948', 'rs:object/5949'], 'jump-across', swampStone, false),
        hook(['rs:object/5099'], 'squeeze-through', brimhavenPipe),
        hook(['rs:object/3803', 'rs:object/3804'], 'climb', veryEasyRocks),
        hook(['rs:object/5110', 'rs:object/5111'], 'jump-from', brimhavenStones),
        hook(['rs:object/5088', 'rs:object/5090'], 'walk-across', brimhavenLog),
        { ...hook(['rs:object/9315'], 'jump-onto', championsStone), arriveDelay: true },
        hook(['rs:object/9328', 'rs:object/9329', 'rs:object/9330'], 'walk-across', log(33, 'x', ARDOUGNE_LOG)),
        hook(['rs:object/9322', 'rs:object/9324'], 'walk-across', log(48, 'y', SINCLAIR_LOG)),
        hook(['rs:object/9319'], 'climb-up', chain(true)),
        hook(['rs:object/9320'], 'climb-down', chain(false)),
        hook(['rs:object/9321'], 'squeeze-through', crevice),
        hook(['rs:object/2231'], 'climb', rockSlide),
        hook(['rs:object/9337'], 'squeeze-through', salveNorthRailing),
        hook(['rs:object/9334'], 'squeeze-through', salveSouthRailing),
        hook(['rs:object/9335'], 'climb', salveRocksUp),
        hook(['rs:object/9336'], 'climb', salveRocksDown),
        hook(['rs:object/9308'], 'jump-down', downWeatheredWall),
        hook(['rs:object/9307'], 'jump-up', upWeatheredWall),
    ],
};
