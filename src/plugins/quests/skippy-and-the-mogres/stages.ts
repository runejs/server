import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Skippy and the Mogres, a miniquest of 24 October 2005 (Jagex's news of that day): a drunk on the shore by Rimmington is brought to his senses by a bucket
 * of water, a bowl of nettle tea and a hangover cure, and remembers what it was that came out of the sea.
 *
 * OSRS recording 3299 has all of it, t17357 to t17456, line by line; what it does not show is in OSRS's transcripts, whose words the RuneScape wiki has the
 * same. What is proven and what not: plans/server/review/skippy-and-the-mogres-sources.md.
 *
 * Stages are Jagex's varbit 1344 (skippy_state), by which the 435 cache shows him: drunk, damp, hungover and sober. He is one for everybody.
 */
export const QUEST_ID = 'rs:skippy_and_the_mogres';
/** The NPC of the world, which shows each player one of four. */
export const SKIPPY = 'rs:unnamed_2795';
/** Those four, as whom he is clicked: drunk, damp, hungover and sober. */
export const AS_SEEN = ['rs:skippy', 'rs:skippy:2797', 'rs:skippy:2798', 'rs:skippy:2799'];
const STATE_VARBIT = 1344;
const SOBER = 3;

export const Stage = {
    drunk: 0,
    /** Drenched, and waiting for his tea. */
    damp: 1,
    /** Warm, with a hangover. */
    hungover: 2,
} as const;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const skippyVarps: QuestVarps = quest => [{ varbit: STATE_VARBIT, value: quest.complete ? SOBER : Number(quest.progress) }];

export const WATER = 'rs:bucket_of_water';
export const BUCKET = 'rs:bucket';
export const CURE = 'rs:hangover_cure';
export const BOOT = 'rs:forlorn_boot';
/** Nettle tea in a bowl or a cup, with milk or without, and what each leaves ("Skippy is happy to drink it out of a bowl", the RuneScape wiki, 19 October 2006). */
export const TEAS: Record<string, string> = {
    'rs:nettle_tea': 'rs:bowl',
    'rs:nettle_tea:4240': 'rs:bowl',
    'rs:cup_of_tea:4242': 'rs:empty_cup',
    'rs:cup_of_tea:4243': 'rs:empty_cup',
};
