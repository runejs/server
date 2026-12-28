import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findNpc } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { setMeekRule } from '@plugins/combat/core/meek';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { GRATE, Loc } from './cage';
import { QUEST_ID, stateOf, update } from './stages';

/** The rats' poisoned supper, and the gate they break on the way out: Lost City 377's quest_cog_food_trough.rs2 and cog_dungeon_rat.rs2. */
export const RAT = 'rs:dungeon_rat:224';
export const RAT_POISON = 'rs:rat_poison';
export const TROUGH = 40;
export const BACK_GATE = 39;

const SUPPER_AT = new Position(2586, 9654, 0);
const BEFORE_BACK_GATE = new Position(2579, 9656, 0);
const HEAR_OF_IT_WITHIN = 10;
/** npc_queue(11, 0, 4), and random_range(6, 7) after it. */
const EATS_FOR = 4;
const [RUNS_AT_LEAST, RUNS_AT_MOST] = [6, 7];
/** npc_delay(1): from the fall to its end. */
const LIES_FOR = 2;

const poisoned = new WeakSet<Npc>();
/** A rat with the poison in it fights nobody any more. */
setMeekRule('clock-tower-rats', npc => poisoned.has(npc));
setHuntRule('clock-tower-rats', npc => !poisoned.has(npc));

/** Waits, and says whether the rat still lives. */
const livesOn = async (rat: Npc, ticks: number): Promise<boolean> => {
    await activeWorld.ticks(ticks);
    return rat.exists && !isDying(rat);
};
/** The nearest it can get to a tile, which may be a thing's own: npc_walk goes straight at it and is held before it. */
const makesFor = (rat: Npc, { x, y }: Position): void => {
    const isBeside = (atX: number, atY: number): boolean => Math.max(Math.abs(atX - x), Math.abs(atY - y)) <= 1;
    rat.haltRandomMovement();
    if (!isBeside(rat.position.x, rat.position.y)) {
        rat.pathfinding.walkToReach(isBeside, 16, { x, y, width: 1, length: 1 });
    }
};

/** Makes for it for so many ticks, and again in each that another's back has held it up: a step somebody stands on is tried anew, as in the game. */
const runsTo = async (rat: Npc, to: Position, ticks: number): Promise<boolean> => {
    makesFor(rat, to);
    for (let tick = 0; tick < ticks; tick++) {
        if (!(await livesOn(rat, 1))) {
            return false;
        }
        if (tick < ticks - 1 && !rat.walkingQueue.moving()) {
            makesFor(rat, to);
        }
    }
    return true;
};

/**
 * It leaves its fight for the trough, makes for the gate at the back, falls there and is gone, to come back as any other does.
 *
 * UNVERIFIED (MF-193): the ticks, and that nothing is heard of it: Lost City's. A film of it would settle both.
 */
const diesOfIt = async (rat: Npc): Promise<void> => {
    poisoned.add(rat);
    if (!(await livesOn(rat, 1))) {
        return;
    }
    combatStateOf(rat).target = null;
    rat.interaction.cancel();
    rat.walkingQueue.clear();
    if (!(await runsTo(rat, SUPPER_AT, EATS_FOR))) {
        return;
    }
    if (!(await runsTo(rat, BEFORE_BACK_GATE, randomBetween(RUNS_AT_LEAST, RUNS_AT_MOST)))) {
        return;
    }
    // Nobody strikes it any more
    combatStateOf(rat).dying = true;
    rat.haltRandomMovement();
    rat.walkingQueue.clear();
    const falls = findNpc(RAT)?.combatAnimations?.death;
    if (falls !== undefined) {
        rat.playAnimation(falls);
    }
    await activeWorld.ticks(LIES_FOR);
    if (rat.exists) {
        rat.kill();
    }
};

export const poisonsTrough = ({ player, object }: ItemOnObjectAction): void => {
    if (player.removeFirstItem(RAT_POISON) === -1) {
        return;
    }
    update(player, { ratsPoisoned: true });
    player.sendQuestVarps(QUEST_ID);
    player.sendMessage('The rats swarm towards the poisoned food...');
    player.sendMessage('...and devour it hungrily.');
    player.sendMessage('You see them smashing against the gates in a panic.');
    player.sendMessage('They seem to be dying.');

    const isNear = ({ position: { x, y, level } }: Npc): boolean =>
        level === object.level && Math.max(Math.abs(x - object.x), Math.abs(y - object.y)) <= HEAR_OF_IT_WITHIN;
    activeWorld
        .findNpcsByKey(RAT, player.instance.instanceId)
        .filter(rat => rat.exists && !isDying(rat) && !poisoned.has(rat) && isNear(rat))
        .forEach(rat => void diesOfIt(rat));
};

export const goesThroughBackGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!stateOf(player).ratsPoisoned) {
        player.sendMessage('This door does not seem to be openable.');
        return;
    }
    const read = await dialogue(
        [player],
        [text => `The death throes of the rats seem to have shaken the door\nloose of its hinges. You pick it up and go through.`],
    );
    if (read) {
        await walkThroughDoor(player, object, Loc.gateLeaf, onDoorAxis(player, object), { sound: GRATE });
    }
};
