import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { random, randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf, isDying, underAttackBy } from '@plugins/combat/core/combat-state';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';

/**
 * The village's armed goblins quarrel over their colours: a red and a green one fight, shouting, until one of them is dead.
 * Five films of August 2006 to April 2007 and OSRS recording 3271 have it (research/GOBLIN-VILLAGE-QUARREL.md). They strike
 * at each other as monsters do; nothing is left lying, as no player made the kill, and the winner goes back to its wandering
 * with its wounds.
 */

export type Colour = 'red' | 'green';

/** By the colour of their mail in the 435 cache. */
const VILLAGERS: Record<string, Colour> = {
    'rs:goblin_red_with_sprear': 'red',
    'rs:goblin_red_with_shield': 'red',
    'rs:goblin_green_with_sprear': 'green',
    'rs:goblin_green_with_shield': 'green',
};
export const ARMED_GOBLINS = Object.keys(VILLAGERS);

export const colourOf = (goblin: Npc): Colour => VILLAGERS[goblin.key];

/** Goblin Village and the path south of its gate, by where its goblins live: map square 46,54. */
const inTheVillage = ({ x, y }: Position): boolean => x >> 6 === 46 && y >> 6 === 54;

/** Each colour's shouts, as heard on the films and in the recording. */
export const SHOUTS: Record<Colour, string[]> = {
    red: ['Red armour best!', 'Red not green!', 'Red red red!', 'Stupid greenie!', 'Green armour stupid!'],
    green: ['Green armour best!', 'Green not red!', 'Green!', 'Stupid reddie!', 'Red armour stupid!'],
};

// UNVERIFIED (CQ-41): what starts one. The films have a pair in every one of them, as a rule one at a time and never more than
// two, side by side, nobody running to a fight; the one start on film came some three seconds after the last fight had ended,
// between two who already stood there. So here: one at a time, from five ticks after the last, between the first two of
// different colours who stand still side by side, whichever looks round first. More starts on film would settle it.
const NEXT_AFTER = 5;

// UNVERIFIED (CQ-42): how often they shout: 24 times from a pair in 68 seconds, some 113 ticks, on films of 8 January and 3 March
// 2007 (1sCNG0Nn_pk, 0:20 to 1:08; BAYOHH9izpM, 2:34 to 2:54). OSRS recording 3271 has 14 in 83. Counted from stills, which do not
// say whether a shout goes with a blow; a film of more stills a second would.
const SHOUT_CHANCE = 1 / 10;

// UNVERIFIED (CQ-43): that a player who attacks one of the two is refused, "Someone else is fighting that.", by the single-way
// rule that counts any attacker. No film shows anybody try. One that does would settle it.

interface Village {
    /** The armed goblins, each with where it was when it last looked round. */
    goblins: Map<Npc, Position>;
    fighting: [Npc, Npc] | null;
    /** The tick the last quarrel ended. */
    quietSince: number;
}

const villages = new WeakMap<WorldInstance, Village>();

const villageOf = (npc: Npc): Village => {
    let village = villages.get(npc.instance);
    if (!village) {
        village = { goblins: new Map(), fighting: null, quietSince: Number.NEGATIVE_INFINITY };
        villages.set(npc.instance, village);
    }
    return village;
};

/** Whom the goblin is quarrelling with, if it is. */
export const rivalOf = (npc: Npc): Npc | null => {
    const fighting = villages.get(npc.instance)?.fighting;
    return fighting?.includes(npc) ? (fighting.find(goblin => goblin !== npc) ?? null) : null;
};

/** On neighbouring tiles, not diagonally. */
export const sideBySide = (a: Position, b: Position): boolean => a.level === b.level && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;

/**
 * Standing with nothing to do: not fighting anyone, talking or walking. One that wanders has no steps left to take between two
 * ticks, so it stands still only if it is where it last looked round.
 */
const atEase = (goblin: Npc, lastSeenAt: Position | undefined): boolean =>
    !!lastSeenAt?.equals(goblin.position) &&
    goblin.exists &&
    !isDying(goblin) &&
    !goblin.interaction.active &&
    !goblin.delayManager.isDelayed() &&
    !goblin.walkingQueue.moving() &&
    underAttackBy(goblin).length === 0;

const stillFighting = ([a, b]: [Npc, Npc]): boolean =>
    [a, b].every(goblin => goblin.exists && !isDying(goblin)) && (combatStateOf(a).target === b || combatStateOf(b).target === a);

const quarrel = async (village: Village, one: Npc, other: Npc): Promise<void> => {
    startCombat(one, other, npcStrategy(one));
    const fighting: [Npc, Npc] = [one, other];
    if (!stillFighting(fighting)) {
        return;
    }
    village.fighting = fighting;
    await schedule(1);
    while (stillFighting(fighting)) {
        for (const goblin of fighting) {
            if (random() < SHOUT_CHANCE) {
                const shouts = SHOUTS[colourOf(goblin)];
                goblin.say(shouts[randomBetween(0, shouts.length - 1)]);
            }
        }
        await schedule(1);
    }
    village.fighting = null;
    village.quietSince = one.tickQueue.currentTick;
};

/** Looks round every tick while anybody is near enough for the goblin to be awake, and starts on a rival beside it. */
const lookRound = async (goblin: Npc): Promise<void> => {
    const village = villageOf(goblin);
    const { goblins } = village;
    goblins.set(goblin, goblin.position.copy());
    try {
        while (goblin.exists) {
            await goblin.tickQueue.requestTicks({ ticks: 1, pausable: true });
            const wasAt = goblins.get(goblin);
            goblins.set(goblin, goblin.position.copy());
            if (village.fighting || goblin.tickQueue.currentTick - village.quietSince < NEXT_AFTER || !atEase(goblin, wasAt)) {
                continue;
            }
            const rival = [...goblins].find(
                ([other, at]) => colourOf(other) !== colourOf(goblin) && sideBySide(goblin.position, other.position) && atEase(other, at),
            );
            if (rival) {
                void quarrel(village, goblin, rival[0]);
            }
        }
    } catch {
        // It has left the world, and its queue with it
    } finally {
        goblins.delete(goblin);
    }
};

export const settleInTheVillage: npcInitActionHandler = ({ npc }) => {
    if (inTheVillage(npc.initialPosition)) {
        void lookRound(npc);
    }
};
