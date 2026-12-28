import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { isDying } from './combat-state';
import { npcDetailsOf } from './npc-details';

/**
 * How far from its pursuer a retreating NPC runs before it gives up running and goes back to its business.
 */
const ESCAPED_DISTANCE = 25;

const MAX_RANGE_BEYOND_WANDER = 2;

/** How many ticks a retreat may go without a step before it ends (Lost City 377's playerEscapeMode stuckCounter). */
const STUCK_TICKS = 5;

/** As far from home as its max range lets it on both axes: cornered there, it keeps its retreat up. */
const atMaxRangeBothWays = (npc: Npc, maxRange: number): boolean => {
    const home = npc.initialPosition;
    return Math.abs(npc.position.x - home.x) >= maxRange && Math.abs(npc.position.y - home.y) >= maxRange;
};

/**
 * Whether the NPC's config has it run at these hitpoints: the game's `retreat` parameter.
 */
export const shouldRetreat = (npc: Npc): boolean => {
    const threshold = npcDetailsOf(npc)?.combat?.retreatHitpoints;
    return threshold !== undefined && npc.skills.hitpoints.level <= threshold;
};

/** Each NPC's retreat under way, by a token of its own: called off, the token is gone and the run stops. */
const retreating = new WeakMap<Npc, object>();

export const isRetreating = (npc: Npc): boolean => retreating.has(npc);

/**
 * Ends the NPC's retreat at once, to fight instead: it takes no further step away, and does not go back to wandering.
 */
export const callOffRetreat = (npc: Npc): void => {
    retreating.delete(npc);
};

/**
 * One step away from the pursuer, as the game takes it: the diagonal away when it is open and keeps the NPC
 * within its max range of home, else whichever single axis away is open, west or east before north or south. Null when none is.
 */
const stepAway = (npc: Npc, from: Actor, maxRange: number): Position | null => {
    const dx = from.position.x >= npc.position.x ? -1 : 1;
    const dy = from.position.y >= npc.position.y ? -1 : 1;
    const home = npc.initialPosition;
    const withinHome = (x: number, y: number): boolean => Math.max(Math.abs(x - home.x), Math.abs(y - home.y)) <= maxRange;

    const candidates: [number, number][] = [
        [dx, dy],
        [dx, 0],
        [0, dy],
    ];
    for (const [stepX, stepY] of candidates) {
        const step = new Position(npc.position.x + stepX, npc.position.y + stepY, npc.position.level);
        if (withinHome(step.x, step.y) && npc.pathfinding.canStep(npc.position, step)) {
            return step;
        }
    }
    return null;
};

/**
 * Runs from the attacker a tile a tick, staying within reach of home, until far enough away, until the
 * attacker is gone, until it has had no step to take for five ticks short of its max range both ways, or until
 * death; then wanders again (Lost City 377's playerEscapeMode). The NPC does not fight while it runs: its combat
 * loop sees it retreating and ends on its next check. It picks each step in the turn it takes it, as the game's engine does: whoever has
 * stepped into its way earlier in the tick is gone round, and costs it none (OSRS recordings 90, 424, 1718 and 1863). `range` is how far from home it may run, for an NPC with no
 * combat config to say so (Hans).
 */
export const retreat = async (npc: Npc, from: Actor, range?: number): Promise<void> => {
    if (retreating.has(npc)) {
        return;
    }
    const run = {};
    retreating.set(npc, run);
    const running = (): boolean => retreating.get(npc) === run;
    let calledOff = false;
    npc.haltRandomMovement();
    const maxRange = range ?? npcDetailsOf(npc)?.combat?.maxRange ?? npc.movementRadius + MAX_RANGE_BEYOND_WANDER;

    let stuck = 0;
    try {
        while (running() && !isDying(npc) && npc.exists) {
            const distance = Math.max(Math.abs(from.position.x - npc.position.x), Math.abs(from.position.y - npc.position.y));
            if (distance > ESCAPED_DISTANCE || from.position.level !== npc.position.level) {
                break;
            }
            // Five ticks with no step away, short of its max range both ways from home, and it gives up running
            if (stuck >= STUCK_TICKS && !atMaxRangeBothWays(npc, maxRange)) {
                break;
            }
            npc.walkingQueue.chooseInTurn(() => {
                const step = running() ? stepAway(npc, from, maxRange) : null;
                stuck = step ? 0 : stuck + 1;
                return step;
            });
            try {
                await npc.tickQueue.requestTicks({ ticks: 1 });
            } catch {
                return;
            }
        }
    } finally {
        calledOff = !running();
        if (!calledOff) {
            retreating.delete(npc);
        }
    }
    // Called off to fight, what it does next is the fight's
    if (!calledOff && npc.exists && !isDying(npc)) {
        npc.resumeWandering();
    }
};
