import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType, turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { logger } from '@runejs/common';
import { eventOver, mayBeVisited } from './events';
import { SMOKE_SOUND, puffOfSmoke } from './smoke';
import { type Throw, throwFar } from './thrown';

/**
 * The NPCs of the random events: each comes for one player, beside whom it appears. Everyone sees it, but it has to do with nobody
 * else, and says so. Lost City 377's macro_events.rs2, and films of 2005 to 2007 where they show it.
 */

/** Beyond this many tiles from the player, or on another floor, one who waits for an answer appears beside them again. */
const KEEPS_WITHIN = 15;
/** An angry one that has given up the chase is gone once the player is farther than this from it. */
const LOSES_BEYOND = 3;
/** None stays longer than this. */
const LIFE_TICKS = 1000;

export interface Visit {
    readonly npc: Npc;
    readonly player: Player;
    /** It waits for nothing more: it has had its answer, or its patience has run out. */
    over: boolean;
    /** Nothing more is to be had from it: it has given what it came with, or is on its way out. */
    done: boolean;
    /** The player is busy with what it asked them: its patience is not tried meanwhile. */
    asking: boolean;
}

const visits = new WeakMap<Npc, Visit>();

/** The visit an NPC is on, if it is a random event's. */
export const visitOf = (npc: Npc): Visit | undefined => visits.get(npc);

const NEIGHBOURS: [number, number][] = [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
];

/** A tile beside the player that they could step onto, so never one behind a wall or a counter; null when there is none. */
export const tileBeside = (player: Player): Position | null => {
    const { x, y, level } = player.position;
    const free = NEIGHBOURS.map(([dx, dy]) => new Position(x + dx, y + dy, level)).filter(tile =>
        player.pathfinding.canStep(player.position, tile),
    );
    return free[Math.floor(random() * free.length)] ?? null;
};

/**
 * A visitor's own ticks: they end with it, by a rejection. They count from the tick it is seen to come in, whichever way it came: one
 * brought between ticks, by the player's clock, has its first turn in that very tick, which is none of the wait.
 */
export const visitorTicks = (npc: Npc, ticks: number): Promise<void> => {
    const comesInThisTick = !turnClock.inProgress && npc.tickQueue.currentTick === 0;
    return npc.tickQueue.requestTicks({ ticks: comesInThisTick ? ticks + 1 : ticks, type: QueueType.SOFT });
};

const smokeAt = (npc: Npc): void => puffOfSmoke(npc.instance, npc.position);

/** Gone, with a puff of smoke for all who see it and its sound for the player it came to: unless it takes them along, and what they hear is of where they land. */
export const vanish = ({ npc, player }: Visit, isHeard = true): void => {
    smokeAt(npc);
    if (isHeard && !player.hasLeft) {
        player.playSound(SMOKE_SOUND.goes);
    }
    npc.despawn();
};

const apart = (npc: Npc, player: Player): number =>
    Math.max(Math.abs(player.position.x - npc.position.x), Math.abs(player.position.y - npc.position.y));

/**
 * Still with the player: beside them again if they have gone far, or up or down a stair. False when there is nobody to be with, for
 * they have left, are dead, or are where no event comes.
 */
const keepUp = ({ npc, player }: Visit): boolean => {
    if (!mayBeVisited(player)) {
        return false;
    }
    if (npc.position.level !== player.position.level || apart(npc, player) > KEEPS_WITHIN) {
        const beside = tileBeside(player);
        if (beside) {
            npc.teleport(beside);
            smokeAt(npc);
            player.playSound(SMOKE_SOUND.comes);
        }
    }
    npc.follow(player);
    return true;
};

/** Something the visitor says and does. */
export type Act = (visit: Visit) => void;

export interface Caller {
    npc: string;
    /** It appears in a puff of smoke. The greeting has its sound. */
    smoke: boolean;
    greets: Act;
    /** Ticks from its greeting to its first reminder, and between them. */
    everyTicks: number;
    reminders: Act[];
    /** One wait after the last reminder: what comes of ignoring it. */
    ignored: Act;
    /** Its player is gone, or is where it cannot follow. */
    loses: (visit: Visit) => Promise<void>;
}

/** Puts a visitor beside the player it comes for. */
export const appears = async (player: Player, beside: Position, npcKey: string, smoke: boolean): Promise<Visit> => {
    const npc = await activeWorld.spawnNpc(npcKey, beside, 'SOUTH', 0, player.instance, { respawn: false });
    const visit: Visit = { npc, player, over: false, done: false, asking: false };
    visits.set(npc, visit);
    if (smoke) {
        smokeAt(npc);
    }
    return visit;
};

/** Whether the player can be spoken to now: a script that holds them (a log being crossed) is waited out. */
const inTheMiddleOfSomething = (player: Player): boolean => !player.hasLeft && player.lock.has('cutscene');

const waitsForAnAnswer = async (visit: Visit, caller: Caller): Promise<void> => {
    const { npc, player } = visit;
    // Taken out of the world before it had its answer, as one that has been killed is
    npc.onLeave(() => {
        if (!visit.over) {
            visit.over = true;
            eventOver(player);
        }
    });
    caller.greets(visit);
    npc.follow(player);
    for (const act of [...caller.reminders, caller.ignored]) {
        await visitorTicks(npc, caller.everyTicks);
        while (!visit.over && (visit.asking || inTheMiddleOfSomething(player))) {
            await visitorTicks(npc, 1);
        }
        if (visit.over) {
            return;
        }
        if (!keepUp(visit)) {
            visit.over = true;
            visit.done = true;
            npc.interaction.cancel();
            eventOver(player);
            await caller.loses(visit);
            return;
        }
        act(visit);
    }
};

/** Lets an NPC's script run on by itself. It ends with the NPC, whose waits are rejected, in plain words, when it has gone. */
export const whileThere = (script: Promise<void>): void => {
    script.catch(reason => {
        if (typeof reason !== 'string') {
            logger.error("A random event's script failed", reason);
        }
    });
};

/** Brings an NPC that waits for its player to talk to it. False when there is no room beside them. */
export const bringCaller = (player: Player, caller: Caller): boolean => {
    const beside = tileBeside(player);
    if (!beside) {
        return false;
    }
    whileThere(appears(player, beside, caller.npc, caller.smoke).then(visit => waitsForAnAnswer(visit, caller)));
    return true;
};

/** The chase has ended (the player outran it, died, or left), and the player is nowhere near. */
export const isLostBy = ({ npc, player }: Visit): boolean =>
    player.hasLeft ||
    player.instance !== npc.instance ||
    (combatStateOf(npc).target === null && (npc.position.level !== player.position.level || apart(npc, player) > LOSES_BEYOND));

/** Watches an NPC that has set upon its player until it has lost them, looking up every so many ticks. */
export const untilItLosesThem = async (visit: Visit, everyTicks: number): Promise<void> => {
    for (let stayed = 0; stayed < LIFE_TICKS; stayed += everyTicks) {
        await visitorTicks(visit.npc, everyTicks);
        if (isLostBy(visit)) {
            return;
        }
    }
};

/**
 * An ignored visitor sets upon its player until they are away from it, or talk to it after all. `leaves` is what it does once it has
 * lost them; it is gone when that is done.
 */
export const setsUpon =
    ({ leash, everyTicks, leaves }: { leash: number; everyTicks: number; leaves: Act }): Act =>
    visit => {
        const { npc, player } = visit;
        visit.over = true;
        eventOver(player);
        npc.interaction.cancel();
        turnOn(npc, player, { leash });
        whileThere(
            untilItLosesThem(visit, everyTicks).then(async () => {
                visit.done = true;
                leaves(visit);
                await visitorTicks(npc, 3);
                npc.despawn();
            }),
        );
    };

/** Brings an NPC that sets upon its player at once. */
export const bringAttacker = (player: Player, npc: string, attacks: (visit: Visit) => Promise<void>): boolean => {
    const beside = tileBeside(player);
    if (!beside) {
        return false;
    }
    whileThere(appears(player, beside, npc, false).then(attacks));
    return true;
};

/** human_castteleport, as whoever is ignored throws the player away. */
const CASTS = 714;

/** An ignored visitor's end: its words, and a spell that has the player far away and it gone. */
export const throwsAway =
    (words: string | undefined, how?: Throw): Act =>
    visit => {
        const { npc, player } = visit;
        visit.over = true;
        visit.done = true;
        if (words) {
            npc.say(words);
        }
        npc.playAnimation(CASTS);
        whileThere(visitorTicks(npc, 1).then(() => npc.despawn()));
        void throwFar(player, how).finally(() => eventOver(player));
    };

/**
 * An NPC that cannot be fought, though it fights: it has no Attack option, and a spell, a hit back or a blow meant for many passes
 * it by.
 */
const unfightable = new Set<string>();

export const cannotBeFought = (npc: string): void => {
    unfightable.add(npc);
    setAttackRule('random-events', (_player, target) =>
        target.type === 'npc' && unfightable.has((target as Npc).key) ? "You can't attack this npc." : undefined,
    );
};

export interface Answers {
    /** To the player it came for. */
    toItsOwn: (visit: Visit) => Promise<void> | void;
    /** To them again, once they have had their answer. */
    again: (visit: Visit) => Promise<void> | void;
    /** To anyone else; without a visit when it is nobody's. */
    toOthers: (player: Player, npc: Npc, whose: Player | undefined) => Promise<void> | void;
    /** It asks them something, and is done with them only when `hasItsAnswer` says so: `toItsOwn` may be had again until then. */
    asks?: boolean;
}

/** It has what it wanted of its player, who may have another event. */
export const hasItsAnswer = (visit: Visit): void => {
    const { npc, player } = visit;
    visit.over = true;
    visit.done = true;
    visit.asking = false;
    combatStateOf(npc).target = null;
    npc.interaction.cancel();
    eventOver(player);
};

/** "Talk-to", for the player it came for and for everyone else. */
export const talkTo =
    ({ toItsOwn, again, toOthers, asks }: Answers): npcInteractionActionHandler =>
    ({ player, npc }) => {
        const visit = visitOf(npc);
        if (visit?.player !== player) {
            return toOthers(player, npc, visit?.player.hasLeft ? undefined : visit?.player);
        }
        if (visit.done) {
            return again(visit);
        }
        if (!asks) {
            hasItsAnswer(visit);
        }
        return toItsOwn(visit);
    };
