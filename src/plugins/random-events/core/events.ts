import type { SkillTurn } from '@engine/action/pipe/skill-turn.action';
import { streamOf } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { World } from '@engine/world/world';
import { isDying } from '@plugins/combat/core/combat-state';
import { isTolerated } from '@plugins/combat/core/tolerance';
import { inTutorial } from '@plugins/tutorial-island/progress';
import { serverConfig } from '@server/game/game-server';
import * as data from '../../../../data/config/random-events.json';

/**
 * The frame the random events stand in: which there are, whom they may come to, and when.
 *
 * Every five minutes a chance is drawn for each player: one in 24, or one in 12 for who has stayed in the same place for ten
 * minutes. With one due, the next turn at a skill brings an event, or else the player's own five-minute clock does. At most one is
 * with a player at a time.
 *
 * UNVERIFIED (MR-27): how often. The numbers are Lost City 377's own guess; nothing of 2006 says. A long film of one player's
 * training would settle it.
 *
 * UNVERIFIED (MR-43): which one comes. Lost City's guess: of those that may come to the player there and then, each is as likely. Counting
 * them on films of 2005 to 2007 would settle it.
 */
export interface RandomEvent {
    /** What an operator calls it, and a save. */
    key: string;
    /** It comes to anyone, whatever they do. */
    general?: boolean;
    /** Whether this turn at a skill may bring it, for one that belongs to a skill. */
    comesOf?: (turn: SkillTurn) => boolean;
    /** The turn that brings it goes on all the same: it waits for what comes of it. */
    leavesTurn?: boolean;
    /** It comes again to one who logged out before it was done with them. */
    comesBack?: boolean;
    /** Brings it, now. False when it cannot come here, for want of room beside the player say: its chance stays due. */
    begin: (player: Player, turn?: SkillTurn) => boolean;
}

const events = new Map<string, RandomEvent>();

/** Adds an event, replacing any earlier one of its key (a plugin loaded again). */
export const addRandomEvent = (event: RandomEvent): void => {
    events.set(event.key, event);
};

export const randomEventKeys = (): string[] => [...events.keys()];

/** Rolls of its own, so that whether an event is about shifts nothing else in a seeded world. */
const roll = streamOf('random-events');

/** The event each player has with them. */
const withPlayer = new WeakMap<Player, string>();
/** Whose drawn chance is due. */
const due = new WeakSet<Player>();
/** Whose five-minute clock has run out, until a moment when an event may come. */
const clockRanOut = new WeakSet<Player>();
/** Who logged out on an event, and has it coming back to them. */
const returning = new WeakMap<Player, string>();
/** The tick each player came into the world. */
const since = new WeakMap<Player, number>();

const SAVED = 'randomEvent';

/** The event a player has with them, if any. */
export const eventWith = (player: Player): string | undefined => withPlayer.get(player);

/** An event has a player whom it did not come to just now: they logged in where it keeps them. */
export const eventStays = (player: Player, key: string): void => {
    withPlayer.set(player, key);
};

/** The event is done with the player: another may come. */
export const eventOver = (player: Player): void => {
    withPlayer.delete(player);
};

/** Whether no event may come to a player, for something else that they are about: a round of a minigame. */
export type NoEventsRule = (player: Player) => boolean;
const noEvents = new Map<string, NoEventsRule>();

/**
 * Keeps the random events from players as long as a rule says so; one that has come already doesn't follow them there. Jagex's article has them
 * "at any time, and at any place" (17 June to 6 December 2006), so a minigame needs a source to ask for this.
 */
export const setNoEventsRule = (key: string, rule: NoEventsRule): void => {
    noEvents.set(key, rule);
};

/**
 * Whether a player is where events come at all: not on Tutorial Island, nor in an instance (a cutscene's stage, a boss's arena, a
 * quest's), nor held by an encounter, nor dead or gone, nor where a rule keeps them away. Banks and the Wilderness are no refuge (Lost City 377, from film).
 */
export const mayBeVisited = (player: Player): boolean =>
    !player.hasLeft &&
    !player.linkDead &&
    !isDying(player) &&
    !inTutorial(player) &&
    player.instance === activeWorld.globalInstance &&
    !player.lock.confined &&
    ![...noEvents.values()].some(rule => rule(player));

/**
 * Whether a player is free to be taken up by something: no script holds them, and nothing is open in front of them, a trade or the
 * bank's PIN pad among it. Lost City's timers and queues wait for the same.
 */
export const isFree = (player: Player): boolean =>
    !player.lock.has('cutscene') &&
    !player.lock.has('encounter') &&
    !player.delayManager.isDelayed() &&
    !player.interfaceState.hasAnyOpen();

/** Brings an event to a player, if it can come. */
export const bringEvent = (player: Player, key: string, turn?: SkillTurn): boolean => {
    const event = events.get(key);
    if (!event || withPlayer.has(player) || !mayBeVisited(player)) {
        return false;
    }
    withPlayer.set(player, key);
    if (event.begin(player, turn)) {
        return true;
    }
    eventOver(player);
    return false;
};

/** The event it has brought, if one came. */
const bringOneOf = (player: Player, candidates: RandomEvent[], turn?: SkillTurn): RandomEvent | undefined => {
    const event = candidates[Math.floor(roll() * candidates.length)];
    if (!event || !bringEvent(player, event.key, turn)) {
        return undefined;
    }
    due.delete(player);
    return event;
};

/**
 * A turn at a skill, with a chance due: one of the events that come to anyone, or one of the skill's own. True when it takes the turn.
 */
export const turnBringsEvent = (player: Player, turn: SkillTurn): boolean => {
    if (!due.has(player) || player.lock.locked || player.interfaceState.hasModalOpen()) {
        return false;
    }
    const brought = bringOneOf(
        player,
        [...events.values()].filter(event => event.general || event.comesOf?.(turn)),
        turn,
    );
    return brought !== undefined && !brought.leavesTurn;
};

/** Has a chance due for the player, as the draw every five minutes does. */
export const makeEventDue = (player: Player): void => {
    due.add(player);
};

const drawChance = (player: Player): void => {
    const { oneIn, oneInForWhoStays } = data.chance;
    if (roll() * (isTolerated(player) ? oneInForWhoStays : oneIn) < 1) {
        due.add(player);
    } else {
        due.delete(player);
    }
};

const lookAfter = (player: Player, tick: number): void => {
    const cameAt = since.get(player);
    if (cameAt === undefined) {
        return;
    }
    const { everyTicks } = data.chance;
    if (serverConfig.randomEvents !== false) {
        if (tick % everyTicks === 0) {
            drawChance(player);
        }
        if (tick > cameAt && (tick - cameAt) % everyTicks === 0) {
            clockRanOut.add(player);
        }
    }
    if (withPlayer.has(player) || !isFree(player) || !mayBeVisited(player)) {
        return;
    }
    const again = returning.get(player);
    if (again !== undefined) {
        if (bringEvent(player, again)) {
            returning.delete(player);
        }
        return;
    }
    if (clockRanOut.has(player)) {
        clockRanOut.delete(player);
        if (due.has(player)) {
            bringOneOf(
                player,
                [...events.values()].filter(event => event.general),
            );
        }
    }
};

const followed = new WeakSet<World>();

/** Looks after every player's chance at the end of each tick, beside their own queues, which cutscenes and dialogues wait on. */
const followWorld = (world: World): void => {
    if (followed.has(world)) {
        return;
    }
    followed.add(world);
    world.tickComplete.subscribe(() => {
        for (const player of world.playerList) {
            if (player) {
                lookAfter(player, world.currentTick);
            }
        }
    });
};

/** A player has logged in: their clock starts, and an event they logged out on comes back to them. */
export const expectEvents = (player: Player): void => {
    since.set(player, activeWorld.currentTick);
    const left = player.savedMetadata[SAVED];
    delete player.savedMetadata[SAVED];
    if (typeof left === 'string' && events.has(left)) {
        returning.set(player, left);
    }
    // Before the save is written
    player.onLogout(() => {
        const key = withPlayer.get(player) ?? returning.get(player);
        if (key !== undefined && events.get(key)?.comesBack) {
            player.savedMetadata[SAVED] = key;
        }
    });
    followWorld(activeWorld);
};
