import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isPerforming } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { inCombat, isDying } from '@plugins/combat/core/combat-state';
import { talkToRomeo } from './romeo';
import { Stage, stageOf } from './stages';

/**
 * Romeo goes up to somebody standing about near him who knows nothing of Juliet yet, and starts the talk himself: "Romeo approaches you..."
 * in the chat as his first words come up (AJU5eVg5Zls, 20 November 2007, 0:14 and 0:25: the player's mouse is on the quest list; LoKzbkkwbfM,
 * 30 July 2007, 0:00). One he has met, whoever of the two began the talk, is let be until they have been out of his
 * sight for a while.
 *
 * UNVERIFIED (SQ-1): how near one has to stand, how often he does it, and for how long he lets one be. On one film he passes a tile away from
 * such a player without a word (1grrZMIsT88, 24 December 2007, 0:17). A longer film of the square, or a recording, would settle it.
 */
const SEES = 3;
const LOOKS_EVERY = 10;
const GOES_UP_CHANCE = 1 / 4;
/** Somebody within this many tiles is still about, for one meeting. */
const STILL_ABOUT = 15;
const LETS_BE_TICKS = 500;
/** Held up on his way for longer than this, he gives it up. */
const HELD_UP_TICKS = 3;

/** The tick he last had each of those he has met about him. */
const lastAbout = new WeakMap<Player, number>();
const talksWith = new WeakMap<Npc, Set<Player>>();

/** His talk, whoever began it: he goes up to nobody else meanwhile, and not to this one again when it is over. */
export const inTalk =
    <Action extends { npc: Npc; player: Player }>(talk: (action: Action) => unknown) =>
    async (action: Action): Promise<void> => {
        const listeners = talksWith.get(action.npc) ?? new Set();
        talksWith.set(action.npc, listeners.add(action.player));
        lastAbout.set(action.player, activeWorld.currentTick);
        try {
            await talk(action);
        } finally {
            listeners.delete(action.player);
        }
    };

/** One who has left, or has nothing of his before them any more, does not keep him. */
const talks = (romeo: Npc): boolean =>
    [...(talksWith.get(romeo) ?? [])].some(player => player.inWorld && player.interfaceState.chatboxWidget !== null);

/** The talk he begins himself. */
const speak = inTalk(talkToRomeo);

const within = (romeo: Npc, player: Player, tiles: number): boolean =>
    player.position.level === romeo.position.level &&
    Math.max(Math.abs(player.position.x - romeo.position.x), Math.abs(player.position.y - romeo.position.y)) <= tiles;

/** Standing about with nothing on their hands or their screen. */
const standsIdle = (player: Player): boolean =>
    !player.walkingQueue.moving() &&
    !player.interaction.active &&
    !player.delayManager.isDelayed() &&
    !player.lock.locked &&
    !player.interfaceState.hasAnyOpen() &&
    !inCombat(player) &&
    !isDying(player);

const knowsNothing = (player: Player): boolean => stageOf(player) === Stage.notStarted;

/** Somebody to go up to, if there is anybody; and all he has met already are noted as still about. */
const somebody = (romeo: Npc): Player | undefined => {
    const now = activeWorld.currentTick;
    const about = activeWorld
        .findNearbyPlayers(romeo.position, STILL_ABOUT * 2 + 1, romeo.instance.instanceId)
        .filter(player => within(romeo, player, STILL_ABOUT));
    const strangers = about.filter(player => now - (lastAbout.get(player) ?? Number.NEGATIVE_INFINITY) > LETS_BE_TICKS);
    for (const player of about) {
        if (lastAbout.has(player)) {
            lastAbout.set(player, now);
        }
    }
    const near = strangers.filter(
        player =>
            knowsNothing(player) &&
            standsIdle(player) &&
            within(romeo, player, SEES) &&
            hasLineOfSight(romeo.position, player.position, 1, 1, romeo.instance),
    );
    return near[Math.floor(random() * near.length)];
};

const goUpTo = (romeo: Npc, player: Player): void => {
    romeo.haltRandomMovement();
    const letBe = (): void => romeo.resumeWandering();
    let at = romeo.position.key;
    let still = 0;
    romeo.interact({
        target: { kind: 'actor', actor: player },
        pursuit: 'direct',
        arriveDelay: false,
        holds: () => {
            still = romeo.position.key === at ? still + 1 : 0;
            at = romeo.position.key;
            const goesOn = still <= HELD_UP_TICKS && standsIdle(player) && within(romeo, player, SEES + 1);
            if (!goesOn) {
                letBe();
            }
            return goesOn;
        },
        lost: letBe,
        run: () => {
            letBe();
            player.sendMessage('Romeo approaches you...');
            void speak({ player, npc: romeo, position: romeo.position, option: 'talk-to' });
        },
    });
};

export const looksForSomebody: npcInitActionHandler = async ({ npc: romeo }) => {
    try {
        while (romeo.exists) {
            await romeo.tickQueue.requestTicks({ ticks: LOOKS_EVERY, pausable: true });
            const player = somebody(romeo);
            const free = !romeo.interaction.active && !talks(romeo) && !isPerforming(romeo);
            if (player && free && random() < GOES_UP_CHANCE) {
                goUpTo(romeo, player);
            }
        }
    } catch {
        // He has left the world
    }
};
