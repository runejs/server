import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Scorpion Catcher. Lost City 377's quest_scorpcatcher is the ground of it, with the chatbox of a film of 17 October 2007 (9FWqA3_PG0c, 6:18 on),
 * which plays most of the quest. What must be so, line by line: plans/server/review/scorpion-catcher-should-be-so.md.
 *
 * Stages are Jagex's varp 76, which is 6 once the quest is done.
 */
export const QUEST_ID = 'rs:scorpion_catcher';
const VARP = 76;
const COMPLETE = 6;

export const Stage = {
    notStarted: 0,
    started: 1,
    /** The seer has seen the first, by the spiders. */
    toldOfFirst: 2,
    /** And the other two. */
    toldOfAll: 3,
} as const;

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

/** On to a stage, for whoever is not so far yet. */
export const reach = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const scorpionVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];

/** The three: behind Taverley's old wall, in the Barbarian Outpost, and upstairs in the Monastery. */
export type Scorpion = 'A' | 'B' | 'C';
export const SCORPIONS: Record<string, Scorpion> = {
    'rs:kharid_scorpion': 'A',
    'rs:kharid_scorpion:386': 'B',
    'rs:kharid_scorpion:387': 'C',
};

/** A cage by who sits in it. */
export const CAGES: Record<string, string> = {
    '': 'rs:scorpion_cage',
    A: 'rs:scorpion_cage:457',
    B: 'rs:scorpion_cage:460',
    C: 'rs:scorpion_cage:462',
    AB: 'rs:scorpion_cage:458',
    AC: 'rs:scorpion_cage:459',
    BC: 'rs:scorpion_cage:461',
    ABC: 'rs:scorpion_cage:463',
};
export const EMPTY_CAGE = CAGES[''];
export const FULL_CAGE = CAGES.ABC;

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

/** Whether a cage that is carried holds this one. */
export const hasCaught = (player: Player, scorpion: Scorpion): boolean =>
    Object.entries(CAGES).some(([held, cage]) => held.includes(scorpion) && carries(player, cage));

/** Any cage at all, carried or in the bank. */
export const hasACage = (player: Player): boolean => Object.values(CAGES).some(cage => carries(player, cage) || player.bank.has(cage));
