import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import * as course from '../../../../data/config/agility/wilderness.json';
import {
    CLIMBING,
    Glide,
    LOG_BALANCE,
    Sound,
    courseObstacle,
    fall,
    fallDamage,
    glide,
    keepsFooting,
    onObstacle,
    pDelay,
    stumbleAndFall,
    walkOver,
    walkOverTo,
} from './obstacles';
import { ShortcutSound } from './shortcut-moves';

/**
 * The Wilderness agility course (level 52), after 2004Scape's wilderness_course.rs2: the ridge past the gates, the
 * pipe, the ropeswing over the pit, the stepping stones over lava, the log over spikes and the rocks up to the top.
 * Each obstacle answers the tick the player arrives (ARRIVE-TIMING: +0).
 */

// UNVERIFIED (NS-6): how likely each obstacle is to fail (every keepsFooting below) is OSRS's, as Jagex gave it in January 2024
// (Mod Ash). Nothing of 2006 gives the odds; a Knowledge Base page or a post by Jagex from then would settle it.
const COURSE = 'wilderness';
/** The ridge's south door and the course's double gates, and the leaves they swing to (2004Scape's next_loc_stage). */
const SOUTH_DOOR_LEAF = 1541;
const GATES = { left: 2307, right: 2308, leftOpen: 1562, rightOpen: 1563 };
/** Where the north gates' ridge walk starts (2004Scape's 0_46_61_54_26). */
const RIDGE_TOP = new Position(2998, 3930, 0);
/** The pit below the ropeswing and the spikes below the log (2004Scape's 0_46_161_60_53 and 0_46_161_54_42). */
const ROPESWING_PIT = new Position(3004, 10357, 0);
const LOG_PIT = new Position(2998, 10346, 0);
/** Swings and jumps (human_ropeswing_long, ropeswing_long on the rope, human_spot_jump, human_doublepipesqueeze). */
const ROPESWING = 751;
const ROPE_ANIMATION = 497;
const SPOT_JUMP = 741;
const PIPE_SQUEEZE = 749;
/** The ridge's fall into the wolf pit (human_falling_4). */
const FALLING = 768;

const obstacle = (index: number) => course.obstacles[index];
const done = (player: Player, index: number): void => {
    const before = (player.savedMetadata[`agility:${COURSE}`] as number | undefined) ?? 0;
    courseObstacle(player, COURSE, index + 1, course.obstacles.length, course.lapBonus);
    if (index === course.obstacles.length - 1 && before === index) {
        player.sendMessage('You reach the top.');
    }
};

/** Obstacles one player at a time uses: busy until the world's tick in the map, per instance. */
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

const tooLow = (player: Player, level: number, message: string): boolean => {
    if (player.skills.getLevel('agility') >= level) {
        return false;
    }
    void dialogue([player], [text => message]);
    return true;
};

/**
 * Over the ridge's last stretch, or into the wolf pit (2004Scape's fail_ridge): there at once a tick after the stumble, as recorded
 * (OSRS cap451 t15 and t16), where 2004Scape slides them down.
 */
const ridge = async (player: Player, dy: number): Promise<boolean> => {
    if (keepsFooting(player, 200, 250)) {
        await walkOver(player, 0, dy);
        player.overrideStance(null);
        return true;
    }
    player.overrideStance([FALLING, FALLING, FALLING, FALLING, FALLING, FALLING, FALLING]);
    player.playAnimation(764);
    player.playSound(Sound.STUMBLE_LOOP, 10);
    player.sendMessage('You lose your footing and fall into the wolf pit.');
    player.face(new Position(player.position.x - 2, player.position.y, player.position.level), false, false, false);
    await pDelay(0);
    player.overrideStance(null);
    const { x, y, level } = player.position;
    player.teleport(new Position(x + 3, y - 1, level));
    return false;
};

/** The south door: into the course along the ridge, a 52 needed. */
const southDoor = ({ player, object }: ObjectInteractionAction) => {
    if (tooLow(player, course.gateLevel, `You need an Agility level of ${course.gateLevel} to attempt balancing on the ridge.`)) {
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You go through the gate and try to edge over the ridge...');
        await walkThroughDoor(player, object, SOUTH_DOOR_LEAF, false);
        await pDelay(0);
        player.overrideStance(LOG_BALANCE);
        await walkOver(player, 0, 7);
        if (!(await ridge(player, 6))) {
            return;
        }
        player.skills.addExp('agility', course.ridgeXp);
        player.sendMessage('You skillfully balance across the ridge...');
        // Through the course's gates when they stand just ahead, as they do
        const { x, y, level } = player.position;
        const { object: gate } = activeWorld.findObjectAtLocation(player, GATES.left, new Position(x, y + 1, level));
        if (gate) {
            await walkThroughDoubleDoor(player, gate, GATES, onDoorAxis(player, gate));
        } else {
            player.teleport(new Position(x, y + 2, level));
        }
    });
};

/** The north gates: out of the course along the ridge. */
const northGates = ({ player, object }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.sendMessage('You go through the gate and try to edge over the ridge...');
        await walkThroughDoubleDoor(player, object, GATES, onDoorAxis(player, object));
        await pDelay(0);
        player.overrideStance(LOG_BALANCE);
        await walkOverTo(player, RIDGE_TOP);
        await walkOver(player, 0, -6);
        if (!(await ridge(player, -6))) {
            return;
        }
        player.sendMessage('You skillfully balance across the ridge...');
        await pDelay(0);
        player.skills.addExp('agility', course.ridgeXp);
        player.playSound(Sound.DOOR_OPEN);
        const { x, y, level } = player.position;
        player.teleport(new Position(x, y - 2, level));
    });

const pipe = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y >= 3939) {
        player.sendMessage("You can't enter the pipe from this side.");
        return;
    }
    if (tooLow(player, course.pipeLevel, `You need an Agility level of ${course.pipeLevel} to squeeze through the pipe.`)) {
        return;
    }
    return onObstacle(player, async () => {
        const mouth = new Position(position.x, position.y - 1, position.level);
        if (!player.position.equals(mouth)) {
            await pDelay(0);
            await walkOverTo(player, mouth);
        }
        if (inUse(player, 'pipe', 4)) {
            player.sendMessage('The pipe is being used');
            return;
        }
        await pDelay(0);
        await glide(player, PIPE_SQUEEZE, 30, new Position(position.x, position.y + 2, position.level), 30, 126, Glide.NORTH, 3);
        player.playSound(Sound.SQUEEZE_IN);
        await pDelay(0);
        // Out at the far end's mouth, and through the far pipe
        const farMouth = new Position(position.x, position.y + 9, position.level);
        player.teleport(farMouth);
        await pDelay(0);
        await glide(player, PIPE_SQUEEZE, 30, new Position(farMouth.x, farMouth.y + 3, farMouth.level), 30, 126, Glide.NORTH, 3);
        player.playSound(Sound.SQUEEZE_IN);
        player.skills.addExp('agility', obstacle(0).xp);
        done(player, 0);
    });
};

const ropeswing = ({ player, object, position }: ObjectInteractionAction) => {
    const start = new Position(position.x, position.y + 1, position.level);
    if (player.position.y > start.y) {
        player.sendMessage('You cannot do that from here.');
        return;
    }
    return onObstacle(player, async () => {
        const distance = Math.max(Math.abs(player.position.x - start.x), Math.abs(player.position.y - start.y));
        await pDelay(0);
        player.teleport(start);
        if (distance > 0) {
            await pDelay(distance);
        }
        if (!keepsFooting(player, 200, 250)) {
            fall(player, ROPESWING_PIT, fallDamage(player, 0.15), 'You slip and fall to the pit below.');
            return;
        }
        if (inUse(player, 'ropeswing', 2)) {
            void dialogue([player], [text => 'The rope swing is being used']);
            return;
        }
        player.instance.animateGameObject(object, ROPE_ANIMATION);
        await glide(player, ROPESWING, 20, new Position(start.x, start.y + 5, start.level), 45, 70, Glide.NORTH, 0);
        player.sendMessage('You skillfully swing across.');
        player.playSound(Sound.SWING_ACROSS);
        player.skills.addExp('agility', obstacle(1).xp);
        done(player, 1);
    });
};

const steppingStones = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.sendMessage('You carefully start crossing the stepping stones...');
        const jumpTo = async (stones: number) => {
            // jump, two ticks to each stone, as recorded (r233 #449 and five more, 57 of 57)
            player.playSound(ShortcutSound.JUMP);
            await glide(player, SPOT_JUMP, 0, new Position(position.x - stones, position.y, position.level), 15, 30, Glide.WEST, 1);
        };
        for (const stones of [0, 1, 2]) {
            await jumpTo(stones);
        }
        if (!keepsFooting(player, 180, 250)) {
            const { x, y, level } = player.position;
            await stumbleAndFall(
                player,
                new Position(x, y + 2, level),
                new Position(position.x + 1, position.y + 3, position.level),
                fallDamage(player, 0.2),
                '...You lose your footing and fall into the lava.',
            );
            player.playSound(Sound.SIZZLE);
            return;
        }
        for (const stones of [3, 4, 5]) {
            await jumpTo(stones);
        }
        player.skills.addExp('agility', obstacle(2).xp);
        player.sendMessage('...You safely cross to the other side.');
        done(player, 2);
    });

const log = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.teleport(new Position(position.x + 1, position.y, player.position.level));
        await pDelay(0);
        player.sendMessage('You walk carefully across the slippery log...');
        player.overrideStance(LOG_BALANCE);
        player.playSound(Sound.LOG_BALANCE, 3);
        await walkOver(player, -4, 0);
        if (!keepsFooting(player, 200, 250)) {
            const { x, y, level } = player.position;
            await stumbleAndFall(
                player,
                new Position(x, y + 2, level),
                LOG_PIT,
                fallDamage(player, 0.15),
                'You slip and fall onto the spikes below.',
            );
            player.overrideStance(null);
            const landed = player.position;
            player.teleport(new Position(landed.x, landed.y - 1, landed.level));
            return;
        }
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, -3, 0);
        player.sendMessage('You skillfully edge across the gap.');
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, -1, 0);
        player.overrideStance(null);
        player.skills.addExp('agility', obstacle(3).xp);
        done(player, 3);
    });

const rocks = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        player.overrideStance(CLIMBING);
        player.playSound(Sound.CLIMBING_LOOP, 7);
        await walkOverTo(player, new Position(position.x, position.y, player.position.level));
        await walkOver(player, 0, -3);
        player.overrideStance(null);
        done(player, 4);
    });

const hook = (objectIds: string | string[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

/** An obstacle's hook, its objects as the course data names them (by key). */
const obstacleHook = (index: number, options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds: obstacle(index).objects,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_wilderness',
    hooks: [
        hook('rs:object/2309', 'open', southDoor),
        hook(['rs:object/2307', 'rs:object/2308'], 'open', northGates),
        obstacleHook(0, 'squeeze-through', pipe),
        obstacleHook(1, 'swing-on', ropeswing),
        obstacleHook(2, 'cross', steppingStones),
        obstacleHook(3, 'walk-across', log),
        obstacleHook(4, 'climb', rocks),
    ],
};
