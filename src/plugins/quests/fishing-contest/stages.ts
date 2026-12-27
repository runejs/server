import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Fishing Contest as Jagex reworked it on 10 April 2006, which is the one our cache has: OSRS's transcript for the words (RuneScape's where that is
 * silent), and Lost City 377, whose script is the quest before the rework, for what the rework left alone. What must be so, line by line:
 * plans/server/review/quest-fishing-contest.md, and research's page beside it.
 *
 * UNVERIFIED (MF-195): those words, but for the lines Lost City has too; all faces but the two of a champion's welcome; how the stranger goes over to
 * the willow; that the fee is not asked for again after calling it quits, and the journal. A film of 2006 would settle them.
 *
 * Stages are varp 11. Varp 12 tells of the pipe, the fee and the stranger, by Jagex's names of its bits.
 */
export const QUEST_ID = 'rs:fishing_contest';
const VARP = 11;
const COMPLETE = 5;
const CONTEST_VARP = 12;
const [GARLIC_IN_PIPE, PAID, STRANGER_GONE] = [1 << 0, 1 << 2, 1 << 4];

export const Stage = {
    notStarted: 0,
    hasPass: 1,
    fishesByWillow: 2,
    fishesByPipes: 3,
    hasWon: 4,
} as const;

/** What the quest saves besides its stage. */
export interface ContestState {
    garlicInPipe: boolean;
    paid: boolean;
    /** What they have caught in the contest that is on, fish by fish. */
    caught: string[];
    /** The stranger has fled the smell, over to the willow. */
    strangerGone: boolean;
}
const UNTOUCHED: ContestState = { garlicInPipe: false, paid: false, caught: [], strangerGone: false };

export const stateOf = (player: Player): ContestState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<ContestState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
export const competes = (player: Player): boolean => [Stage.fishesByWillow, Stage.fishesByPipes].some(stage => stage === stageOf(player));
export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

export const contestVarps: QuestVarps = quest => {
    const { garlicInPipe, paid, strangerGone } = { ...UNTOUCHED, ...quest.metadata };
    return [
        { varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) },
        {
            varp: CONTEST_VARP,
            value: (garlicInPipe ? GARLIC_IN_PIPE : 0) | (paid ? PAID : 0) | (strangerGone ? STRANGER_GONE : 0),
        },
    ];
};

export const PASS = 'rs:fishing_pass';
export const TROPHY = 'rs:fishing_trophy';
export const COINS = 'rs:coins';
export const CARP = 'rs:raw_giant_carp';
export const SARDINE = 'rs:raw_sardine';
export const SHRIMPS = 'rs:raw_shrimp';
export const CATCHES_IN_ALL = 3;
