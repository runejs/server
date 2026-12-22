import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import * as data from '../../../../data/config/agility/shortcuts.json';
import {
    Glide,
    LOG_BALANCE,
    Sound,
    climb,
    fall,
    fallDamage,
    glide,
    keepsFooting,
    onObstacle,
    pDelay,
    stumbleAndFall,
    tick,
    walkOver,
    walkOverTo,
} from './obstacles';
import { leapToStone } from './shortcut-moves';

/**
 * The agility shortcuts 2004Scape has, each as its script plays it (skill_agility/scripts/shortcuts.rs2 and the
 * Yanille agility dungeon's), with the levels and XP the OSRS wiki gives where they differ (data/config/agility/
 * shortcuts.json says which). Each answers the tick the player arrives (ARRIVE-TIMING: agility at +0).
 */

/** Animations, by 2004Scape's names. */
const ROPESWING = 751;
const ROPE_ANIMATION = 497;
const PIPE_SQUEEZE = 749;
const CRUMBLED_WALL = 840;
const STILE = 839;
/** The underwall tunnel (OSRS's agilty_shortcut_enter_hole, tunnel_walk, exit_hole: in the 435 cache). */
const TUNNEL_ENTER = 2589;
const TUNNEL_WALK = 2590;
const TUNNEL_EXIT = 2591;
const WOBBLE_AND_FALL_LEFT = 770;
const WOBBLE_AND_FALL_RIGHT = 771;
const STUMBLE = 764;
const MONKEYBARS = scriptedStance(745, 744, 745);
const MONKEYBARS_ON = 742;
const MONKEYBARS_OFF = 743;
const FALLING = scriptedStance(766, 766);
const SWIMMING = scriptedStance(773, 772, 773);
const DROWNING = scriptedStance(765, 765);
const SIDESTEP_LEFT = { into: 753, stance: scriptedStance(757, 756, 757), out: 759 };
const SIDESTEP_RIGHT = { into: 752, stance: scriptedStance(755, 754, 755), out: 758 };

const at = (tile: number[]): Position => new Position(tile[0], tile[1], tile[2] ?? 0);
const distance = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** A box saying the player's Agility is too low, or nothing when it is high enough. */
const tooLow = (player: Player, level: number, message: string): boolean => {
    if (player.skills.getLevel('agility') >= level) {
        return false;
    }
    void dialogue([player], [text => message]);
    return true;
};

/** Shortcuts one player at a time uses: busy until the world's tick in the map, per instance. */
const busyUntil = new Map<string, number>();
const inUse = (player: Player, what: string, ticks: number): boolean => {
    const key = `${player.instance.instanceId}:${what}`;
    const now = activeWorld.currentTick;
    if ((busyUntil.get(key) ?? -1) >= now) {
        return true;
    }
    busyUntil.set(key, now + ticks);
    return false;
};

/** Falador's crumbling wall by the west bank, crossed either way since September 2005 (Lost City 377's script). */
const faladorWall = ({ player, position }: ObjectInteractionAction) => {
    if (tooLow(player, data.faladorWall.level, `You need an Agility level of ${data.faladorWall.level} to climb the wall.`)) {
        return;
    }
    return onObstacle(player, async () => {
        const west = player.position.x > position.x;
        const end = new Position(position.x + (west ? -1 : 1), position.y, position.level);
        await glide(player, CRUMBLED_WALL, 20, end, 45, 70, west ? Glide.WEST : Glide.EAST, 0);
        player.skills.addExp('agility', data.faladorWall.xp);
        // No message: OSRS records none on the crossing (cap1437, cap1551, cap3279)
        player.playSound(Sound.CLIMB_WALL);
    });
};

/** A stile, over and a step on (2004Scape's fullstyle): across its line, whichever way it faces. */
const stile = ({ player, object, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        // A stile facing north or south is crossed east to west; one facing east or west, north to south
        const acrossX = object.orientation === 1 || object.orientation === 3;
        const far = acrossX ? player.position.x > position.x : player.position.y > position.y;
        const step = far ? -1 : 1;
        const start = far
            ? new Position(position.x + (acrossX ? 1 : 0), position.y + (acrossX ? 0 : 1), position.level)
            : new Position(position.x, position.y, position.level);
        const end = far
            ? new Position(position.x, position.y, position.level)
            : new Position(start.x + (acrossX ? 1 : 0), start.y + (acrossX ? 0 : 1), start.level);
        const direction = acrossX ? (far ? Glide.WEST : Glide.EAST) : far ? Glide.SOUTH : Glide.NORTH;
        player.teleport(start);
        await pDelay(0);
        await glide(player, STILE, 30, end, 30, 94, direction, 2);
        player.teleport(new Position(end.x + (acrossX ? step : 0), end.y + (acrossX ? 0 : step), end.level));
    });

/** The climbing rocks out of Yanille, one way. */
const yanilleRocks = ({ player, position }: ObjectInteractionAction) => {
    if (tooLow(player, data.yanilleRocks.level, `You need an Agility level of ${data.yanilleRocks.level} to climb the wall.`)) {
        return;
    }
    player.teleport(new Position(position.x, position.y + 3, position.level));
    player.skills.addExp('agility', data.yanilleRocks.xp);
    player.playSound(Sound.CLIMB_WALL);
    player.sendMessage('You climb over the wall.');
};

/** The log over the river at the Coal Trucks, either way. */
const coalTrucksLog = ({ player, position }: ObjectInteractionAction) => {
    if (tooLow(player, data.coalTrucksLog.level, `You need an Agility level of ${data.coalTrucksLog.level} to balance on this log.`)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x < 2602 ? 1 : -1;
        player.teleport(new Position(position.x - way, position.y, player.position.level));
        await pDelay(0);
        player.sendMessage('You walk carefully across the slippery log...');
        player.overrideStance(LOG_BALANCE);
        await walkOver(player, way, 0);
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, 3 * way, 0);
        player.playSound(Sound.LOG_BALANCE, 1);
        await walkOver(player, way, 0);
        player.overrideStance(null);
        player.skills.addExp('agility', data.coalTrucksLog.xp);
        player.sendMessage('...You make it safely to the other side.');
    });
};

/** The log over the river north of Shilo Village, with a long swim for a lost footing. */
const shiloLog = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const west = player.position.x >= 2909;
        const across = west ? -2 : 2;
        const turn = west ? new Position(2907, 3055, 0) : new Position(2909, 3056, 0);
        const shore = west ? new Position(2905, 3056, 0) : new Position(2909, 3058, 0);
        const ashore = west ? new Position(2903, 3057, 0) : new Position(2909, 3059, 0);
        player.sendMessage('You attempt to walk across the slippery log.');
        player.overrideStance(LOG_BALANCE);
        const { x, y, level } = player.position;
        player.teleport(new Position(x + across, y, level));
        await pDelay(0);
        if (!keepsFooting(player, 90, 250)) {
            player.sendMessage('You lose your footing and fall into the water.');
            player.overrideStance(FALLING);
            player.playAnimation({ id: STUMBLE, delay: 5 });
            player.face(new Position(player.position.x, player.position.y + 2, level), false, false, false);
            await pDelay(0);
            player.playSound(Sound.POOL_PLOP);
            player.exactMove(new Position(2908, 3050, 0), 9, Glide.NORTH, false, 6);
            player.overrideStance(SWIMMING);
            await pDelay(0);
            player.sendMessage("You're being washed down the river.");
            for (let stretch = 0; stretch < 2; stretch++) {
                player.teleport(new Position(player.position.x, player.position.y + 2, level));
                await pDelay(1);
            }
            player.sendMessage("You feel like you're drowning...");
            player.teleport(turn);
            await pDelay(1);
            player.sendMessage('You finally come to shore.');
            player.teleport(shore);
            await pDelay(1);
            player.overrideStance(null);
            await walkOverTo(player, ashore);
            player.skills.addExp('agility', data.shiloLog.failXp);
            dealDamage(player, { damage: fallDamage(player, 0.06) });
            return;
        }
        player.sendMessage('You make it across the log without any problems.');
        player.teleport(new Position(player.position.x + across, player.position.y, level));
        await pDelay(2);
        player.overrideStance(null);
        player.skills.addExp('agility', data.shiloLog.xp);
    });

/** The ropeswings to Moss Giant Island and back, and to the ogres' island. */
const ropeswing =
    (swing: (typeof data.ropeswings.swings)[number]) =>
    ({ player, object }: ObjectInteractionAction) => {
        const start = at(swing.start);
        const far = distance(player.position, start);
        if (far > 3) {
            player.sendMessage('You cannot do that from here.');
            return;
        }
        // The way back from the inner island is not barred by level, or a player could be stranded there
        if (!swing.noLevel && player.skills.getLevel('agility') < data.ropeswings.level) {
            player.sendMessage(`You need an agility level of ${data.ropeswings.level} to attempt to swing on this vine.`);
            return;
        }
        return onObstacle(player, async () => {
            await pDelay(0);
            await walkOverTo(player, start);
            if (inUse(player, swing.object, 4)) {
                void dialogue([player], [text => 'The rope swing is being used']);
                return;
            }
            if (far > 0) {
                await pDelay(swing.noLevel ? Math.max(0, far - 1) : 0);
            }
            player.instance.animateGameObject(object, ROPE_ANIMATION);
            await glide(player, ROPESWING, 20, at(swing.end), 45, 70, swing.direction, 0);
            player.sendMessage('You skillfully swing across.');
            player.playSound(Sound.SWING_ACROSS);
            player.skills.addExp('agility', data.ropeswings.xp);
        });
    };

/** Monkey bars, hand over hand: Edgeville's dungeon, and Yanille's, which can be fallen from. */
const monkeybars =
    (bars: (typeof data.monkeybars.bars)[number]) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (
            position.y !== bars.exemptY &&
            tooLow(player, bars.level, `You need an Agility level of ${bars.level} to swing across the bars.`)
        ) {
            return;
        }
        return onObstacle(player, async () => {
            const fromEnd = position.y > bars.start[1];
            const start = at(fromEnd ? bars.end : bars.start);
            const way = fromEnd ? -1 : 1;
            await pDelay(0);
            await walkOverTo(player, start);
            player.face(new Position(start.x, start.y + way, start.level), false, false, false);
            player.overrideStance(MONKEYBARS);
            player.playAnimation(MONKEYBARS_ON);
            player.playSound(Sound.MONKEYBARS_ON);
            await pDelay(0);
            player.playSound(Sound.MONKEYBARS_LOOP, 4, 40);
            await walkOver(player, 0, way);
            await pDelay(0);
            if (!keepsFooting(player, bars.lowFail, bars.highFail)) {
                const landing = fromEnd ? new Position(2599, 9555, 0) : new Position(2598, 9556, 0);
                fall(player, landing, fallDamage(player, 0.15), 'You miss the hand hold and fall to the level below.');
                player.playAnimation(MONKEYBARS_OFF);
                player.overrideStance(null);
                await pDelay(0);
                return;
            }
            player.teleport(new Position(player.position.x, player.position.y + 3 * way, player.position.level));
            await pDelay(0);
            player.playSound(Sound.MONKEYBARS_LOOP, 3);
            await walkOver(player, 0, way);
            player.overrideStance(null);
            player.skills.addExp('agility', data.monkeybars.xp);
            player.playAnimation(MONKEYBARS_OFF);
            player.playSound(Sound.MONKEYBARS_OFF);
            await pDelay(0);
        });
    };

/** The splash of a fall into water (spot anim watersplash). */
const WATERSPLASH = 68;

/** The stepping stones over the river east of Shilo Village, a stone at a time, as recorded (r230 #355 t6328-6340). */
const karamjaStone = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.equals(position)) {
        player.sendMessage("You can't do that from here.");
        return;
    }
    if (
        tooLow(player, data.karamjaStones.level, `You need an Agility level of ${data.karamjaStones.level} to cross the stepping stones.`)
    ) {
        return;
    }
    return onObstacle(player, async () => {
        const south = player.position.y > position.y;
        const way = south ? -1 : 1;
        const direction = south ? Glide.SOUTH : Glide.NORTH;
        await leapToStone(player, position, { animation: 20, sound: 30, start: 48, end: 60 });
        // Jagex's odds, as the OSRS wiki charts them
        if (!keepsFooting(player, 50, 253)) {
            // UNVERIFIED (CW-16): the fall from here on is Lost City 377's, which dates only its last two lines (a picture of
            // late 2005). A recording of a fall off these stones would settle it.
            const { level } = player.position;
            const bound = Math.floor(player.skills.getLevel('hitpoints') / 10);
            player.sendMessage('You slip and fall...');
            player.overrideStance(DROWNING);
            const swept = new Position(2928, 2949, 0);
            await glide(player, south ? WOBBLE_AND_FALL_LEFT : WOBBLE_AND_FALL_RIGHT, 30, swept, 52, 100, direction, 1);
            player.playSound(Sound.POOL_PLOP);
            player.teleport(new Position(swept.x + 2, swept.y, swept.level));
            await pDelay(0);
            // The splash where they fell in (Lost City 377's spotanim_map watersplash, a cycle on)
            player.instance.playGraphic(swept, WATERSPLASH, 0, 1);
            await pDelay(0);
            player.overrideStance(SWIMMING);
            player.teleport(new Position(player.position.x + 1, player.position.y + 2 * way, level));
            await pDelay(2);
            player.overrideStance(null);
            player.teleport(new Position(player.position.x, player.position.y + 2 * way, level));
            await pDelay(2);
            player.sendMessage('You get washed up on the side of the river.');
            player.sendMessage('After being nearly half drowned.');
            dealDamage(player, { damage: bound + randomBetween(0, Math.max(0, bound - 1)) + 1 });
            player.skills.addExp('agility', data.karamjaStones.failXp);
            return;
        }
        player.skills.addExp('agility', data.karamjaStones.xp);
        player.sendMessage('You manage to make the jump.');
    });
};

/** The Yanille agility dungeon's pipe, either way. */
const yanillePipe = ({ player, position }: ObjectInteractionAction) => {
    if (tooLow(player, data.yanillePipe.level, `You need ${data.yanillePipe.level} agility to squeeze through the pipe.`)) {
        return;
    }
    return onObstacle(player, async () => {
        const east = position.x === 2573;
        const way = east ? 1 : -1;
        const start = east ? new Position(2572, 9506, 0) : new Position(2578, 9506, 0);
        await pDelay(0);
        await walkOverTo(player, start);
        if (inUse(player, 'yanille pipe', 4)) {
            player.sendMessage('The pipe is being used');
            return;
        }
        const direction = east ? Glide.EAST : Glide.WEST;
        await glide(player, PIPE_SQUEEZE, 30, new Position(start.x + 3 * way, start.y, start.level), 30, 126, direction, 3);
        await pDelay(0);
        await glide(player, PIPE_SQUEEZE, 30, new Position(2575 + 3 * way, 9506, 0), 30, 126, direction, 3);
        await pDelay(0);
        player.skills.addExp('agility', data.yanillePipe.xp);
    });
};

/** The Yanille agility dungeon's ledge, sidestepping either way over the pit. */
const yanilleLedge = ({ player, position }: ObjectInteractionAction) => {
    if (tooLow(player, data.yanilleLedge.level, `You need an Agility level of ${data.yanilleLedge.level} to cross the ledge.`)) {
        return;
    }
    const south = position.y > 9518;
    const way = south ? -1 : 1;
    const sidestep = south ? SIDESTEP_RIGHT : SIDESTEP_LEFT;
    const start = south ? new Position(2580, 9520, 0) : new Position(2580, 9512, 0);
    if (!south && !player.position.equals(start)) {
        return;
    }
    if (inUse(player, 'yanille ledge', 5)) {
        player.sendMessage('The ledge is being used');
        return;
    }
    return onObstacle(player, async () => {
        player.playAnimation(sidestep.into);
        player.overrideStance(sidestep.stance);
        player.sendMessage('You put your foot on the ledge and try to edge across...');
        if (south) {
            player.teleport(new Position(start.x, start.y + 2 * way, start.level));
            await pDelay(0);
            await walkOver(player, 0, 2 * way);
        } else {
            await walkOverTo(player, new Position(start.x, start.y + 4 * way, start.level));
        }
        if (!keepsFooting(player, 65, 355)) {
            const { x, y, level } = player.position;
            await stumbleAndFall(
                player,
                new Position(x - 2, y, level),
                new Position(2578, 9580, 0),
                Math.floor((player.skills.getLevel('hitpoints') * 20) / 100),
                'You slip and fall to the pit below.',
            );
            player.overrideStance(null);
            return;
        }
        inUse(player, 'yanille ledge', 4);
        await walkOver(player, 0, 3 * way);
        await walkOver(player, 0, way);
        await pDelay(0);
        player.playAnimation(sidestep.out);
        player.overrideStance(null);
        player.skills.addExp('agility', data.yanilleLedge.xp);
        player.sendMessage('You skillfully edge across the gap.');
    });
};

/** The Yanille agility dungeon's rubble, up (67) and down. */
const rubbleUp = ({ player }: ObjectInteractionAction) => {
    if (
        tooLow(player, data.yanilleRubble.level, `You need an Agility level of ${data.yanilleRubble.level} to climb this pile of rubble.`)
    ) {
        return;
    }
    return onObstacle(player, async () => {
        await climb(player, data.yanilleRubble.xp, new Position(2615, 9506, 0));
        player.sendMessage('You climb up the pile of rubble...');
    });
};

const rubbleDown = ({ player }: ObjectInteractionAction) => {
    player.sendMessage('You climb down the pile of rubble...');
    player.teleport(new Position(2616, 9571, 0));
};

/**
 * The underwall tunnels of September 2005, under Falador's south wall (26), the Varrock-Edgeville wall (21) and
 * Yanille's (16), where Lost City 377 and the 2006 map have them. The crossing is OSRS's, recorded (rune-js-research, research/MOVEMENT.md):
 * two ticks after arriving the player drops onto the tunnel's mouth, the next tick comes up at the far mouth, and the
 * tick after steps off it.
 */
const tunnel =
    (level: number, mouth: Position, farMouth: Position, exit: Position, direction: number) =>
    ({ player }: ObjectInteractionAction) => {
        if (player.skills.getLevel('agility') < level) {
            player.sendMessage(`You need an agility level of ${level} to attempt to climb under this wall.`);
            return;
        }
        return onObstacle(player, async () => {
            const facing = direction as 0 | 1 | 2 | 3;
            await pDelay(1);
            player.playAnimation(TUNNEL_ENTER);
            player.playSound(Sound.CLIMB_UNDER);
            player.exactMove(mouth, 30, facing);
            await tick();
            player.playAnimation(TUNNEL_WALK);
            player.exactMove(farMouth, 30, facing);
            await tick();
            player.playAnimation(TUNNEL_EXIT);
            player.exactMove(exit, 30, facing);
        });
    };

const hook = (objectIds: string | string[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_shortcuts',
    hooks: [
        hook('rs:object/11844', 'climb-over', faladorWall),
        hook(['rs:object/993', 'rs:object/7527', 'rs:object/12982'], 'climb-over', stile),
        hook('rs:object/2298', 'climb-up', yanilleRocks),
        hook('rs:object/2296', 'walk-across', coalTrucksLog),
        hook('rs:object/2332', 'cross', shiloLog),
        { ...hook(['rs:object/2333', 'rs:object/2334', 'rs:object/2335'], 'cross', karamjaStone), arriveDelay: true },
        hook('rs:object/2290', 'squeeze-through', yanillePipe),
        hook('rs:object/2303', 'walk-across', yanilleLedge),
        hook('rs:object/2317', 'climb-up', rubbleUp),
        hook('rs:object/2318', 'climb-down', rubbleDown),
        hook('rs:object/9309', 'climb-into', tunnel(26, at([2948, 3310]), at([2948, 3312]), at([2948, 3313]), Glide.NORTH)),
        hook('rs:object/9310', 'climb-into', tunnel(26, at([2948, 3312]), at([2948, 3310]), at([2948, 3309]), Glide.SOUTH)),
        hook('rs:object/9311', 'climb-into', tunnel(21, at([3189, 3493]), at([3192, 3493]), at([3193, 3493]), Glide.EAST)),
        hook('rs:object/9312', 'climb-into', tunnel(21, at([3192, 3493]), at([3189, 3493]), at([3188, 3493]), Glide.WEST)),
        hook('rs:object/9302', 'climb-into', tunnel(16, at([2575, 3111]), at([2575, 3108]), at([2575, 3107]), Glide.SOUTH)),
        hook('rs:object/9301', 'climb-under', tunnel(16, at([2575, 3108]), at([2575, 3111]), at([2575, 3112]), Glide.NORTH)),
        ...data.ropeswings.swings.map(swing => hook(swing.object, 'swing-on', ropeswing(swing))),
        ...data.monkeybars.bars.map(bars => hook(bars.object, 'swing across', monkeybars(bars))),
    ],
};
