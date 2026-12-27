import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Gertrude's Cat. Lost City 377's quest_fluffs.rs2 and gertrude.rs2, with whose words Old School's transcript agrees; Jagex's page of the quest
 * is article 1817 (2 November 2006). What must be so, row by row: plans/server/review/gertrudes-cat-should-be-so.md.
 *
 * Stages are Jagex's varp 180.
 */
export const QUEST_ID = 'rs:gertrudes_cat';
const VARP = 180;
const COMPLETE = 6;

export const Stage = {
    notStarted: 0,
    started: 1,
    paidBoy: 2,
    gaveMilk: 3,
    gaveSardine: 4,
    rescued: 5,
} as const;

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};
export const isDone = (player: Player): boolean => player.getQuest(QUEST_ID).complete;
export const reach = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

export const catVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export const carries = (player: Player, item: string): boolean => player.inventory.has(item);
export const owns = (player: Player, item: string): boolean => carries(player, item) || player.bank.has(item);

export const FLUFFS_KITTEN = 'rs:fluffs_kitten';
