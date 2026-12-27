import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The Fremennik Trials, from Lost City 289 (quest_viking), held against OSRS's transcript, Jagex's manual (1838, 2326) and tip.it's guide and
 * monsters of 2006. What rests on which: plans/server/review/quest-the-fremennik-trials.md.
 *
 * The stage is Jagex's varp 347: 1 once Brundt has spoken for the player, one more for each vote, 10 when they belong to the tribe. How far each
 * trial has gone is Lost City's varp 348, which nothing in the client reads: that is in the quest's metadata here.
 */
export const QUEST_ID = 'rs:the_fremennik_trials';

const VARP = 347;
const STARTED = 1;
const COMPLETE = 10;
/** Of the twelve on the council, how many must be for them. */
export const VOTES_NEEDED = 7;

export type Trial = 'manni' | 'olaf' | 'sigmund' | 'sigli' | 'swensen' | 'peer' | 'thorvald';
/** Taken on, and won: what stands between the two is each trial's own. */
export type TrialState = 'started' | 'won';

export type Ingredient = 'rock' | 'cabbage' | 'potato' | 'onion';
export enum LyreStep {
    begun = 1,
    /** Lalli has named the other human who had wool off him. */
    heardLalli = 2,
    /** Askeladden has given them a rock like the one he sold. */
    hasRock = 3,
    /** The rock did not do it, but a hungry troll may trade for soup. */
    shownRock = 4,
    madeSoup = 5,
}

/** By whom the player has got to in Sigmund's chain, each of whom has named the next. */
export enum TradeStep {
    started = 1,
    sailor,
    olaf,
    yrsa,
    brundt,
    sigli,
    skulgrimen,
    fisherman,
    swensen,
    peer,
    thorvald,
    manni,
    thora,
}

export interface TrialsState {
    trials: Partial<Record<Trial, TrialState>>;
    /** Manni's: the strange object hisses in the pipe, the keg holds beer without alcohol, the salesman has told of it. */
    crackerInPipe?: boolean;
    hasWeakBeer?: boolean;
    knowsSalesman?: boolean;
    /** Olaf's: how far they are with Lalli, what is in his pot, and whether Olaf has said how an epic is written. */
    lyre?: LyreStep;
    soup?: Ingredient[];
    knowsOfEpic?: boolean;
    /** Sigmund's, Sigli's and Peer's. */
    trade?: TradeStep;
    hasBeatenDraugen?: boolean;
    riddle?: number;
    /** In Peer's house: the riddle on its door solved, the disks put in the mural, the chest with the scales opened. */
    house?: { isSolved?: true; disks?: number; hasOpenedChest?: true };
    /** The two halves of the name they are given at the end. */
    name?: [number, number];
}
const AT_FIRST: TrialsState = { trials: {} };

export const stateOf = (player: Player): TrialsState => ({ ...AT_FIRST, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<TrialsState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

/** Read of anybody who speaks to one of the tribe. */
export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isFremennik = (player: Player): boolean => stageOf(player) === COMPLETE;
export const isUnderWay = (player: Player): boolean => stageOf(player) >= STARTED && !isFremennik(player);
export const begins = (player: Player): void => player.setQuestProgress(QUEST_ID, STARTED);

export const votesOf = (player: Player): number => (isUnderWay(player) ? stageOf(player) - STARTED : 0);

export const trialOf = (player: Player, trial: Trial): TrialState | undefined => stateOf(player).trials[trial];
export const takesOn = (player: Player, trial: Trial): void => {
    if (!trialOf(player, trial)) {
        update(player, { trials: { ...stateOf(player).trials, [trial]: 'started' } });
    }
};
/** A vote is given once, and only for a trial taken on. */
export const wins = (player: Player, trial: Trial): void => {
    if (!isUnderWay(player) || trialOf(player, trial) !== 'started') {
        return;
    }
    update(player, { trials: { ...stateOf(player).trials, [trial]: 'won' } });
    player.setQuestProgress(QUEST_ID, stageOf(player) + 1);
};

export const trialsVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];

const FIRST_HALVES = ['Rak', 'Bal', 'Bar', 'Dal', 'Dar', 'Den', 'Dok', 'Jar', 'Jik', 'Lar', 'Ral', 'Ril', 'Sig', 'Tal', 'Thor', 'Ton'];
const SECOND_HALVES = ['lak', 'dar', 'dor', 'dur', 'kal', 'kar', 'kir', 'kur', 'lah', 'lim', 'lor', 'rak', 'tin', 'ton', 'tor', 'vald'];

/** The name the tribe knows the player by. One who was let in before names were given gets theirs when it is first said. */
export const fremennikName = (player: Player): string => {
    const name = stateOf(player).name ?? [randomBetween(0, FIRST_HALVES.length - 1), randomBetween(0, SECOND_HALVES.length - 1)];
    update(player, { name });
    return `${FIRST_HALVES[name[0]]}${SECOND_HALVES[name[1]]}`;
};

/** Brother or sister, to those of the tribe. */
export const sibling = (player: Player): string => (player.appearance.gender === 0 ? 'brother' : 'sister');

export const lyreStep = (player: Player): LyreStep | undefined => stateOf(player).lyre;
/** Never back. */
export const reachesStep = (player: Player, step: LyreStep): void => {
    if ((lyreStep(player) ?? 0) < step) {
        update(player, { lyre: step });
    }
};

/** In the pack or in the bank. */
export const owns = (player: Player, key: string): boolean => player.inventory.has(key) || player.bank.has(key);
