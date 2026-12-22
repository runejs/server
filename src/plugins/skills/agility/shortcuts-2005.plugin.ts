import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { CLIMBING, Glide, Sound, hurt as hurtBy, keepsFooting, onObstacle, pDelay, tick, walkOver, walkOverTo } from './obstacles';
import {
    Seq,
    ShortcutSound,
    balanceLog,
    directionOf,
    hasAgility,
    hopStones,
    hurt,
    jumpOver,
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

/** A straight wall's object type. */
const WALL = 0;

/** Edges a wall closes, by its orientation (west, north, east, south). */
const EDGES: [number, number][] = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
];

/**
 * Which way a jump goes: over a fence (a wall on one edge of its tile), out across that edge from the fence's tile or in
 * across it from the other side; over anything else, on from where the player stands.
 */
const jumpWay = (player: Player, object: { type: number; orientation: number }, position: Position): [number, number] => {
    if (object.type !== WALL) {
        return towards(player.position, position);
    }
    const [ex, ey] = EDGES[object.orientation & 3];
    return player.position.equals(position) ? [ex, ey] : [-ex, -ey];
};

/**
 * The Fremennik strange floor's trap, 2009scape's: up to 6 hitpoints and its line (Mod Ash's rate, research NS-55).
 */
const FLOOR_TRAP: [number, number] = [0, 6];

/**
 * A fence, or the Fremennik dungeon's strange floor: run up to and jumped over. The floor can catch the jumper in its
 * trap, landing them hurt and without the XP.
 */
const jumpTwo =
    (needed: number, xp: number, slip?: { low: number; high: number }) =>
    ({ player, object, position }: ObjectInteractionAction) => {
        if (!hasAgility(player, needed)) {
            return;
        }
        return onObstacle(player, async () => {
            const [dx, dy] = jumpWay(player, object, position);
            await jumpOver(player, new Position(player.position.x + 2 * dx, player.position.y + 2 * dy, player.position.level));
            if (slip && !keepsFooting(player, slip.low, slip.high)) {
                player.sendMessage('You trigger the trap as you jump over it.');
                hurt(player, FLOOR_TRAP);
                return;
            }
            player.skills.addExp('agility', xp);
        });
    };

/** The dungeon pipes (Edgeville 51, Taverley 70): through in two squeezes of three tiles each, ten XP at the end. */
const pipe =
    (needed: number) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!hasAgility(player, needed)) {
            return;
        }
        return onObstacle(player, async () => {
            const [dx, dy] = towards(player.position, position);
            await squeezePipe(player, dx, dy, [3, 3]);
            player.skills.addExp('agility', 10);
        });
    };

/** The Gnome Stronghold's rocks (37): a scramble up onto the ledge and a climb of four tiles, or the same down. */
const gnomeRocks = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 37)) {
        return;
    }
    const up = position.y < 3518;
    return onObstacle(player, async () => {
        await pDelay(2);
        const way = up ? 1 : -1;
        const { x, y, level: z } = player.position;
        player.playAnimation(Seq.CLIMB_ROCKS);
        player.playSound(Sound.CLIMBING_LOOP, 2);
        player.exactMove(new Position(x + way, y + way, z), 60, directionOf(0, way), false, 20);
        await pDelay(3);
        await walkOver(player, way, way);
        await pDelay(1);
        const here = player.position;
        player.playAnimation(Seq.CLIMB_ROCKS);
        player.playSound(Sound.CLIMBING_LOOP, 5);
        player.exactMove(new Position(here.x, here.y + 4 * way, z), 120, directionOf(0, way));
    });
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
const TROLLHEIM_VERY_EASY = 15;
const veryEasyRocks = ({ player, position }: ObjectInteractionAction) => {
    if (player.skills.getLevel('agility') < TROLLHEIM_VERY_EASY) {
        player.sendMessage(`You need an Agility level of at least ${TROLLHEIM_VERY_EASY} to attempt this.`);
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x > position.x ? -1 : 1;
        // Climbing down backwards: facing east going west, as recorded
        const facing = way < 0 ? Glide.EAST : Glide.WEST;
        await pDelay(1);
        const { x, y, level } = player.position;
        if (!keepsFooting(player, 125, 250)) {
            player.playSound(Sound.STUMBLE_LOOP, 10);
            player.playAnimation(Seq.CLIMB_FALL);
            player.exactMove(new Position(x - 2 * way, y, level), 50, facing);
            await pDelay(1);
            player.sendMessage('You fall and hurt yourself.');
            hurtBy(player, Math.floor(player.skills.getLevel('hitpoints') * 0.05) + 1);
            return;
        }
        player.playAnimation({ id: Seq.CLIMB_DOWN_ROCKS, delay: 15 });
        player.exactMove(new Position(x + 2 * way, y, level), 50, facing);
        player.skills.addExp('agility', 1);
        await pDelay(1);
        player.playAnimation(-1);
    });
};

/**
 * The Lumbridge Swamp Caves' stepping stones (1), as recorded (cap3308 t147-153): a mighty leap onto the stone, and
 * four ticks later another off it, two tiles each, 3 XP with the second. Or the slip, at Mod Ash's rate (research
 * NS-53) and as recorded (cap1441 t34-43): four ticks after the first leap "You slip over on the slimy stone.", the
 * fall (764) and stumble_loop; into the water the next tick (the swimming gait, pool_plop); out on the far side two
 * ticks later; "You scramble out of the muddy water." and 1 XP two ticks after that. A slip also puts out the
 * player's light (Mod Ash): we have no lit lights to put out.
 */
const SWAMP_SWIM = scriptedStance(765, 765, 765);
const swampStone = async ({ player, position }: ObjectInteractionAction) => {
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
            player.overrideStance(SWAMP_SWIM);
            player.playSound(Sound.POOL_PLOP);
            await pDelay(1);
            await walkOver(player, 2 * dx, 2 * dy, 'run');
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
    if (!hasAgility(player, 12)) {
        return;
    }
    // From the north end down the recorded path, or back up it from the south
    const south = player.position.y > 9559;
    const path = south
        ? BRIMHAVEN_STONES
        : [...BRIMHAVEN_STONES]
              .reverse()
              .slice(1)
              .concat([new Position(2649, 9562, 0)]);
    return onObstacle(player, async () => {
        await pDelay(1);
        player.sendMessage('You carefully start crossing the stepping stones...');
        await hopStones(player, path);
        player.sendMessage('...You safely cross to the other side.');
        player.skills.addExp('agility', 7.5);
    });
};

/**
 * The stepping stones between Draynor Manor and the Champions' Guild (31, 3 XP), as recorded westbound (r237 #4001
 * t3807-3813): two leaps (769), three tiles and then two, three ticks apart, and the second line and the XP three
 * ticks after the second.
 */
// UNVERIFIED (CW-1): eastbound is not recorded and mirrors westbound, and the fall the OSRS wiki has (1 XP) is left out,
// its rate and look unknown. A recording of either would settle it.
const CHAMPIONS_STONES = { west: 3149, east: 3154, y: 3363 };
const championsStones = async ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 31)) {
        return;
    }
    const { west, east, y } = CHAMPIONS_STONES;
    const way = player.position.x > position.x ? -1 : 1;
    if (!(await walkUpTo(player, new Position(way < 0 ? east : west, y, 0)))) {
        return;
    }
    return onObstacle(player, async () => {
        const leap = (tiles: number) => {
            player.playAnimation({ id: Seq.STONE_LEAP, delay: 19 });
            player.playSound(ShortcutSound.JUMP, 1, 59);
            player.exactMove(new Position(player.position.x + tiles * way, y, 0), 59, directionOf(way, 0), false, 47);
        };
        player.sendMessage('You attempt to balance on the stepping stone.');
        leap(3);
        await pDelay(2);
        leap(2);
        await pDelay(2);
        player.sendMessage('You manage to make it to the other side of the river.');
        player.skills.addExp('agility', 3);
    });
};

/** East Ardougne's log (33): two tiles a tick in the log-balance gait, four XP three ticks after. */
const ardougneLog = ({ player, position }: ObjectInteractionAction) => {
    if (!hasAgility(player, 33)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x < position.x ? 1 : -1;
        await pDelay(1);
        await balanceLog(player, 4 * way, 0);
        await pDelay(2);
        player.skills.addExp('agility', 4);
    });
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

/** Cairn Isle's rock slide (15): four tiles in the climbing gait. */
const rockSlide = ({ player }: ObjectInteractionAction) => {
    if (!hasAgility(player, 15)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x > 2792 ? -1 : 1;
        player.overrideStance(CLIMBING);
        await walkOver(player, 4 * way, 0);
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
const salveSouthRailing = ({ player, position }: ObjectInteractionAction) => {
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

/**
 * Port Phasmatys' weathered wall by the Ectopool (58): down off it (2586, then a level lower a tile east, 2588), or
 * back up, which was not recorded and mirrors it.
 */
const weatheredWall =
    (down: boolean) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!hasAgility(player, 58)) {
            return;
        }
        return onObstacle(player, async () => {
            await tick();
            player.playAnimation(Seq.WALL_JUMP_DOWN);
            player.playSound(ShortcutSound.WALL_JUMP);
            await tick();
            player.teleport(
                down
                    ? new Position(position.x + 1, position.y, position.level - 1)
                    : new Position(position.x, position.y, position.level + 1),
            );
            player.playAnimation(Seq.WALL_LAND);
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
        hook(['rs:object/9300'], 'jump-over', jumpTwo(13, 0)),
        hook(['rs:object/12776'], 'jump-over', jumpTwo(25, 0)),
        // 81 in 2006 (Jagex's Knowledge Base, Oct 2006; OSRS lowered it in 2024)
        hook(['rs:object/9326'], 'jump-over', jumpTwo(81, 5, { low: 1, high: 254 })),
        hook(['rs:object/9295'], 'squeeze-through', pipe(51)),
        hook(['rs:object/9293'], 'squeeze-through', pipe(70)),
        hook(['rs:object/9316', 'rs:object/9317'], 'climb', gnomeRocks),
        hook(['rs:object/9303'], 'climb', trollheimRocks),
        hook(['rs:object/5948', 'rs:object/5949'], 'jump-across', swampStone, false),
        hook(['rs:object/5099'], 'squeeze-through', brimhavenPipe),
        hook(['rs:object/3803', 'rs:object/3804'], 'climb', veryEasyRocks),
        hook(['rs:object/5110'], 'jump-from', brimhavenStones),
        hook(['rs:object/9315'], 'jump-onto', championsStones, false),
        hook(['rs:object/9328', 'rs:object/9329', 'rs:object/9330'], 'walk-across', ardougneLog),
        hook(['rs:object/9319'], 'climb-up', chain(true)),
        hook(['rs:object/9320'], 'climb-down', chain(false)),
        hook(['rs:object/9321'], 'squeeze-through', crevice),
        hook(['rs:object/2231'], 'climb', rockSlide),
        hook(['rs:object/9337'], 'squeeze-through', salveNorthRailing),
        hook(['rs:object/9334'], 'squeeze-through', salveSouthRailing),
        hook(['rs:object/9335'], 'climb', salveRocksUp),
        hook(['rs:object/9336'], 'climb', salveRocksDown),
        hook(['rs:object/9308'], 'jump-down', weatheredWall(true)),
        hook(['rs:object/9307'], 'jump-up', weatheredWall(false)),
    ],
};
