import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { SeededRandomSource, currentSeed, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { ambientOf, startAmbient } from '@engine/world/actor/ambient/runner';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { IN_COMBAT_TICKS } from '@plugins/combat/core/combat-state';
import {
    fightingTooLately,
    isStunned,
    mesbox,
    pickpocketSucceeds,
    pocketOf,
    robPocket,
    stun,
    thievingLevel,
} from '@plugins/skills/thieving/thieving';
import { worldClock } from '@plugins/world/world-clock.plugin';
import { GUARD_SHEETS, RECRUIT, VETERAN } from './guards.characters';
import { EMOTE } from './guards.topics';

const npcs = [VETERAN, RECRUIT];

/**
 * A stream of rolls for one guard, from the world's seed and the guard's post, so that a seeded world replays the
 * guards exactly and the guards' choices never shift the rolls of anything else in it. Unseeded, the game's own.
 */
const rollsFor = (npc: Npc): (() => number) | undefined => {
    const seed = currentSeed();
    if (seed === null) {
        return undefined;
    }

    let hash = 0x811c9dc5;
    for (const character of `${seed}:${npc.key}:${npc.initialPosition.x}:${npc.initialPosition.y}`) {
        hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
    }
    const source = new SeededRandomSource(hash >>> 0);
    return () => source.next();
};

/**
 * A guard becomes a background character on the sheet for its rank, on the world's clock.
 */
const guardInitAction: npcInitActionHandler = ({ npc }) => {
    const sheet = GUARD_SHEETS[npc.key];
    if (sheet) {
        startAmbient(npc, sheet, { hour: () => worldClock.hour(), random: rollsFor(npc) });
    }
};

/**
 * How long a guard glares at a would-be thief before going back to its business, and how long the thief is held.
 */
const CAUGHT_TICKS = 3;

/**
 * How far away another guard can be and still see what happened.
 */
const WITNESS_TILES = 6;

const CAUGHT_LINES: Record<string, string[]> = {
    [VETERAN]: ['Oi! Hands off.', "What do you think you're doing?", 'Not today, thief.'],
    [RECRUIT]: ['Hey! I saw that!', 'Sir! Sir! A thief!', "Er... please don't."],
};

const ATTACKED_LINES: Record<string, string[]> = {
    [VETERAN]: ['Steady on!', "You'll regret that.", 'Guards! ...Oh. That is me.'],
    [RECRUIT]: ['Help! Sir! Help!', 'I am not paid enough for this.', 'Ow! I mean, halt!'],
};

const say = (npc: Npc, lines: Record<string, string[]>): void => {
    const own = lines[npc.key] ?? lines[VETERAN];
    npc.say(own[randomBetween(0, own.length - 1)]);
};

/**
 * Marks the guard and every guard near enough to have seen, so their sheets can bring it up.
 */
const remember = (npc: Npc, mark: string, witnessMark: string): void => {
    ambientOf(npc)?.mark(mark);
    const near = activeWorld.findNearbyNpcs(npc.position, WITNESS_TILES * 2 + 1, npc.instance.instanceId);
    for (const other of near) {
        if (
            other !== npc &&
            Math.max(Math.abs(other.position.x - npc.position.x), Math.abs(other.position.y - npc.position.y)) <= WITNESS_TILES
        ) {
            ambientOf(other)?.mark(witnessMark);
        }
    }
};

/**
 * A hand in a guard's pocket, rolled and paid as the Thieving skill does it (the guard's pocket: level 40). Caught,
 * the guard stops what it was doing, rounds on the thief and says so, and the thief is stunned as any caught thief
 * is; the other guard may have seen. Successful, the guard notices nothing until its purse is missed.
 */
const pickpocket: npcInteractionActionHandler = async ({ player, npc }) => {
    const pocket = pocketOf(npc.key);
    if (!pocket) {
        return;
    }
    if (thievingLevel(player) < pocket.level) {
        mesbox(player, `You need level ${pocket.level} thieving to pick the ${pocket.pocket}.`);
        return;
    }
    if (fightingTooLately(player)) {
        player.sendMessage("You can't pickpocket during combat.");
        return;
    }
    if (isStunned(player)) {
        return;
    }
    player.sendMessage(`You attempt to pick the ${pocket.pocket}.`);
    try {
        await player.tickQueue.requestTicks({ ticks: 1 });
    } catch {
        return;
    }
    if (pickpocketSucceeds(player, pocket)) {
        robPocket(player, pocket);
        remember(npc, 'robbed', 'sawThief');
        return;
    }

    const runner = ambientOf(npc);
    runner?.pause();
    npc.face(player, false);
    say(npc, CAUGHT_LINES);
    npc.playAnimation(EMOTE.angry);
    remember(npc, 'caught', 'sawThief');

    try {
        await stun(
            player,
            npc,
            pocket,
            async ticks => {
                await player.tickQueue.requestTicks({ ticks });
            },
            { quiet: true },
        );
        await npc.tickQueue.requestTicks({ ticks: CAUGHT_TICKS });
    } catch {
        return;
    } finally {
        runner?.resume();
    }
};

const lastCry = new WeakMap<Npc, number>();

/**
 * A blow from a player. The fight itself is the combat plugins' business: the guard fights back, and its sheet
 * waits until the fight is over. Here it cries out once per fight and remembers, so the guards talk about it.
 */
const struck: combatHitActionHandler = ({ source, target }) => {
    if (!source || !isPlayer(source)) {
        return;
    }
    const npc = target as Npc;
    const now = npc.tickQueue.currentTick;
    if (now - (lastCry.get(npc) ?? Number.NEGATIVE_INFINITY) < IN_COMBAT_TICKS) {
        return;
    }
    lastCry.set(npc, now);
    say(npc, ATTACKED_LINES);
    remember(npc, 'attacked', 'sawAttack');
};

export default {
    pluginId: 'promises:custom_guards',
    hooks: [
        {
            type: 'npc_init',
            npcs: npcs,
            handler: guardInitAction,
        },
        {
            type: 'npc_interaction',
            npcs: npcs,
            options: 'pickpocket',
            walkTo: true,
            handler: pickpocket,
        },
        {
            type: 'combat_hit',
            npcs: npcs,
            targets: 'npc',
            handler: struck,
        },
    ],
};
