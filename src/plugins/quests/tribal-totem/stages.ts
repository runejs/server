import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Tribal Totem, from Lost City 377 (quest_totem, with kangai_mau, horacio, rdpt_employee and wizard_cromperty). What must be so, line by line:
 * plans/server/review/totem-should-be-so.md.
 *
 * UNVERIFIED (CQ-116): the talk, the mansion's stairs and lock and the journal: no film is here and no recording has it. Either would settle it.
 *
 * Stages are Lost City's %totemquest, varp 200. Its %handelmort_traps_disabled, varp 201, is read by nothing in the client: what the player has
 * found out about the mansion is in the quest's metadata.
 */
export const QUEST_ID = 'rs:tribal_totem';

export const Stage = {
    notStarted: 0,
    started: 1,
    /** Handelmort's label is on the crate with the teleport block. */
    swappedLabel: 2,
    delivered: 3,
    insideMansion: 4,
} as const;
const COMPLETE = 5;

/** Read of anybody the parcel men, the gardener and the wizard speak to. */
export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

export const totemVarps: QuestVarps = quest => [{ varp: 200, value: quest.complete ? COMPLETE : Number(quest.progress) }];

/** What the player has found out about the mansion, and keeps. */
type Found = 'openedLock' | 'foundTrap';
export const hasFound = (player: Player, what: Found): boolean => player.getQuest(QUEST_ID).metadata[what] === true;
export const finds = (player: Player, what: Found): void => {
    player.getQuest(QUEST_ID).metadata[what] = true;
};

export const LABEL = 'rs:address_label';
export const TOTEM = 'rs:totem';
export const THIEVING_NEEDED = 21;

/** Whether the player has the totem, in the pack or in the bank. */
export const hasTotem = (player: Player): boolean => player.inventory.has(TOTEM) || player.bank.has(TOTEM);
