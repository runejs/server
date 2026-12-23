import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { swingDoor } from '@plugins/objects/doors/walk-through-door';
import * as course from '../../../../data/config/agility/barbarian-outpost.json';
import {
    Glide,
    LOG_BALANCE,
    Sound,
    climb,
    courseObstacle,
    fall,
    fallDamage,
    glide,
    keepsFooting,
    onObstacle,
    pDelay,
    walkOver,
    walkOverTo,
} from './obstacles';

/**
 * The Barbarian Outpost agility course (35), after 2004Scape's barbarian_course.rs2: the pipe in, the ropeswing over
 * the pit, the log over the water, the net, the ledge, and three crumbling walls. The outpost's gate lets only those
 * who finished Alfred Grimhand's Barcrawl through; to anyone else the guard speaks, if one stands near.
 */

// UNVERIFIED (NS-6): how likely each obstacle is to fail (every keepsFooting below) is OSRS's, as its wiki charts it from
// Jagex. Nothing of 2006 gives the odds; a Knowledge Base page or a post by Jagex from then would settle it.
const COURSE = 'barbarian_outpost';
const GUARD = 'rs:barbarian_guard:384';
const GUARD_REACH = 5;
/** The gate's leaves and what they swing to (2004Scape's outpost_gate: loc_1562 and loc_1563). */
const GATE_LEFT = 2115;
const GATE_RIGHT = 2116;
const GATE_LEFT_OPEN = 1563;
const GATE_RIGHT_OPEN = 1562;
/** The pit below the ropeswing (2004Scape's 0_39_155_54_29). */
const ROPESWING_PIT = new Position(2550, 9949, 0);
/** The wall whose crossing finishes the lap (2004Scape's 0_39_55_46_33). */
const LAST_WALL = new Position(2542, 3553, 0);
/** Animations (2004Scape's names): swings, squeezes, the sidestep along the ledge, the wall and the stumble. */
const ROPESWING = 751;
const ROPE_ANIMATION = 497;
const PIPE_SQUEEZE = 749;
const INTO_SIDESTEP = 753;
const SIDESTEP = scriptedStance(757, 756, 757);
const SWIMMING = scriptedStance(773, 772, 773);
const CRUMBLED_WALL = 840;
const STUMBLE = 764;
/** The gate's sound: iron_door_open, as recorded (cap1060 tick 439) and as Lost City's outpost_gate.rs2 has it. */
const GATE_SOUND = 71;
/** The gate's leaves stand open two ticks: recorded, opened at tick 439 and shut at 441 (cap1060). */
const GATE_OPEN_TICKS = 2;
/** Lost City's spotanim_map(watersplash, ..., 0, 3) where the player goes into the water off the log. */
const WATERSPLASH = 68;
const WATERSPLASH_DELAY = 3;

const obstacle = (index: number) => course.obstacles[index];
const done = (player: Player, index: number): void => courseObstacle(player, COURSE, index + 1, course.obstacles.length, course.lapBonus);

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

/**
 * The outpost's gate: in for a barcrawler, and for anybody else the guard's word, with which the barcrawl begins (Lost City 377's
 * outpost_gate.rs2, where it opens when he is not within five tiles). Out for everybody, as the operator has ruled: who trained here
 * before the barcrawl was on the server is not shut in.
 */
// UNVERIFIED (CQ-63): that it opens with no guard near is Lost City 377's alone; the gate is on no film and in no recording of somebody
// who has not done the barcrawl. One would settle it.
const gate = async ({ player, object }: ObjectInteractionAction) => {
    const leaving = player.position.x > object.x;
    if (!leaving && findQuest(course.barcrawl) && !questStageReached(questProgressOf(player, course.barcrawl), 'complete')) {
        const guard = activeWorld.npcList.find(
            (npc): npc is Npc =>
                !!npc &&
                npc.key === GUARD &&
                npc.instanceId === player.instance.instanceId &&
                npc.position.withinInteractionDistance(player.position, GUARD_REACH),
        );
        if (guard) {
            player.actionPipeline.call('npc_interaction', player, guard, guard.position, 'talk-to');
            return;
        }
    }
    player.playSound(GATE_SOUND);
    const gateTile = new Position(object.x, object.y, object.level);
    player.teleport(leaving ? gateTile : new Position(object.x + 1, object.y, object.level));
    for (const [id, open, orientation] of [
        [GATE_RIGHT, GATE_RIGHT_OPEN, 3],
        [GATE_LEFT, GATE_LEFT_OPEN, 1],
    ] as const) {
        const at = id === object.objectId ? gateTile : new Position(object.x, object.y + (id === GATE_LEFT ? 1 : -1), object.level);
        const { object: leaf } = activeWorld.findObjectAtLocation(player, id, at);
        if (leaf) {
            void swingDoor(player.instance, leaf, open, orientation, GATE_OPEN_TICKS);
        }
    }
};

const pipe = ({ player, position }: ObjectInteractionAction) => {
    const fromOutpost = player.position.y > position.y;
    if (fromOutpost && player.skills.getLevel('agility') < course.pipeLevel) {
        void dialogue([player], [text => `You need an Agility level of ${course.pipeLevel} to squeeze through the pipe.`]);
        return;
    }
    return onObstacle(player, async () => {
        const start = new Position(position.x, position.y + (fromOutpost ? 2 : -1), position.level);
        await pDelay(0);
        await walkOverTo(player, start);
        if (inUse(player, 'pipe', 4)) {
            player.sendMessage('The pipe is being used');
            return;
        }
        const end = new Position(start.x, start.y + (fromOutpost ? -3 : 3), start.level);
        await glide(player, PIPE_SQUEEZE, 30, end, 30, 126, fromOutpost ? Glide.SOUTH : Glide.NORTH, 3);
        player.playSound(Sound.SQUEEZE_IN);
        player.skills.addExp('agility', course.pipeXp);
        await pDelay(0);
    });
};

const ropeswing = ({ player, object, position }: ObjectInteractionAction) => {
    const start = new Position(position.x, position.y + 4, position.level);
    if (player.position.y < start.y) {
        player.sendMessage('You cannot do that from here.');
        return;
    }
    return onObstacle(player, async () => {
        const distance = Math.max(Math.abs(player.position.x - start.x), Math.abs(player.position.y - start.y));
        await pDelay(0);
        if (!keepsFooting(player, 200, 280)) {
            fall(player, ROPESWING_PIT, fallDamage(player, 0.15), 'You slip and fall to the pit below.');
            const { x, y, level } = player.position;
            player.teleport(new Position(x + 1, y - 1, level));
            return;
        }
        player.teleport(start);
        if (inUse(player, 'ropeswing', 3)) {
            void dialogue([player], [text => 'The rope swing is being used']);
            return;
        }
        if (distance > 0) {
            await pDelay(distance);
        }
        player.instance.animateGameObject(object, ROPE_ANIMATION);
        await glide(player, ROPESWING, 20, new Position(start.x, start.y - 5, start.level), 45, 70, Glide.SOUTH, 0);
        player.sendMessage('You skillfully swing across.');
        player.playSound(Sound.SWING_ACROSS);
        player.skills.addExp('agility', obstacle(0).xp);
        done(player, 0);
    });
};

const log = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.teleport(new Position(position.x + 1, position.y, player.position.level));
        await pDelay(0);
        player.sendMessage('You walk carefully across the slippery log...');
        player.overrideStance(LOG_BALANCE);
        await walkOver(player, -2, 0);
        player.playSound(Sound.LOG_BALANCE, 4);
        await walkOver(player, -4, 0);
        if (!keepsFooting(player, 180, 260)) {
            const { x, y, level } = player.position;
            player.sendMessage('...You lose your footing and fall into the water.');
            player.playAnimation(STUMBLE);
            player.playSound(Sound.STUMBLE_LOOP, 10);
            player.face(new Position(x, y - 2, level), false, false, false);
            await pDelay(0);
            player.sendMessage('Something in the water bites you!');
            player.playSound(Sound.WATERSPLASH);
            player.exactMove(new Position(x, y - 1, level), 5, Glide.SOUTH);
            player.instance.playGraphic(new Position(x, y - 1, level), WATERSPLASH, 0, WATERSPLASH_DELAY);
            player.overrideStance(SWIMMING);
            await pDelay(0);
            player.teleport(new Position(x, y - 3, level));
            await pDelay(0);
            await walkOver(player, 0, -1);
            player.overrideStance(null);
            dealDamage(player, { damage: fallDamage(player, 0.09) });
            return;
        }
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, -3, 0);
        player.sendMessage('...You make it safely to the other side.');
        await walkOver(player, -1, 0);
        player.overrideStance(null);
        player.skills.addExp('agility', obstacle(1).xp);
        done(player, 1);
    });

const net = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.x <= position.x) {
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You climb the netting...');
        await climb(player, obstacle(2).xp, new Position(position.x - 1, position.y + 1, position.level + 1));
        done(player, 2);
    });
};

const ledge = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        await pDelay(0);
        player.sendMessage('You put your foot on the ledge and try to edge across...');
        player.playAnimation(INTO_SIDESTEP);
        player.overrideStance(SIDESTEP);
        await walkOver(player, -1, 0);
        player.playSound(Sound.BALANCING_LEDGE, 2, 10);
        await walkOver(player, -1, 0);
        if (!keepsFooting(player, 200, 280)) {
            player.playAnimation(STUMBLE);
            player.playSound(Sound.STUMBLE_LOOP, 10);
            player.sendMessage('You slip and fall onto the spikes below.');
            await pDelay(0);
            const { x, y, level } = player.position;
            player.exactMove(new Position(x, y - 1, level), 12, Glide.SOUTH);
            await pDelay(0);
            player.overrideStance(null);
            player.teleport(new Position(x, y - 1, level - 1));
            dealDamage(player, { damage: fallDamage(player, 0.15) });
            await pDelay(0);
            return;
        }
        player.playSound(Sound.BALANCING_LEDGE);
        await walkOver(player, -2, 0);
        player.playSound(Sound.BALANCING_LEDGE);
        player.overrideStance(null);
        const { x, y, level } = player.position;
        player.teleport(new Position(x, y - 1, level));
        player.sendMessage('You skillfully edge across the gap.');
        await pDelay(0);
        player.skills.addExp('agility', obstacle(3).xp);
        done(player, 3);
    });

const wall = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.x > position.x) {
        player.sendMessage('You cannot climb that from this side.');
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You climb the low wall...');
        const start = new Position(position.x - 1, position.y, position.level);
        await pDelay(0);
        await walkOverTo(player, start);
        player.playSound(Sound.CLIMB_WALL, 1, 40);
        await glide(player, CRUMBLED_WALL, 30, new Position(start.x + 2, start.y, start.level), 30, 100, Glide.EAST, 2);
        player.skills.addExp('agility', obstacle(4).xp);
        if (position.equals(LAST_WALL)) {
            done(player, 4);
        }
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
    pluginId: 'rs:agility_barbarian_outpost',
    hooks: [
        hook(['rs:object/2115', 'rs:object/2116'], 'open', gate),
        hook('rs:object/2287', 'squeeze-through', pipe),
        obstacleHook(0, 'swing-on', ropeswing),
        obstacleHook(1, 'walk-across', log),
        obstacleHook(2, 'climb-over', net),
        obstacleHook(3, 'walk-across', ledge),
        obstacleHook(4, 'climb-over', wall),
    ],
};
