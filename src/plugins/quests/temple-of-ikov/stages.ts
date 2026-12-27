import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Temple of Ikov, from Lost City 377 (quest_ikov, whole). What must be so, line by line: plans/server/review/ikov-should-be-so.md.
 *
 * UNVERIFIED (CQ-117): cameras, ticks, chances and the journal, and those words that no film shows. The film sCl0GprumNE (2 April 2007), of
 * which only the text is here, has most of the talk word for word; its picture would settle most of the rest.
 *
 * Stages are Lost City's %ikov, varp 26. Its varps 27 and 28 are read by nothing in the client: the gate that stays open and the chest that has
 * arrows are in the quest's metadata.
 */
export const QUEST_ID = 'rs:temple_of_ikov';

export const Stage = {
    notStarted: 0,
    started: 10,
    disabledTrap: 20,
    pulledLever: 30,
    beatWarrior: 40,
    metWinelda: 50,
    crossedLava: 60,
    helpsArmadyl: 70,
} as const;
/** Done, for the one or for the other. */
export const DONE = { forArmadyl: 80, forLucien: 90 } as const;

const servedLucien = (metadata: Record<string, unknown>): boolean => metadata.forLucien === true;

/** Which of the two whoever is done has done it for. */
export const hasServedLucien = (player: Player): boolean => servedLucien(player.getQuest(QUEST_ID).metadata);

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    if (progress !== 'complete') {
        return Number(progress);
    }
    return hasServedLucien(player) ? DONE.forLucien : DONE.forArmadyl;
};
export const isDone = (player: Player): boolean => stageOf(player) >= DONE.forArmadyl;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};
export const completes = (player: Player, side: keyof typeof DONE): void => {
    if (isDone(player)) {
        return;
    }
    player.getQuest(QUEST_ID).metadata.forLucien = side === 'forLucien';
    player.setQuestProgress(QUEST_ID, 'complete');
};

export const ikovVarps: QuestVarps = quest => [
    { varp: 26, value: quest.complete ? (servedLucien(quest.metadata) ? DONE.forLucien : DONE.forArmadyl) : Number(quest.progress) },
];

export const LUCIENS_PENDANT = 'rs:pendant_of_lucien';
export const ARMADYLS_PENDANT = 'rs:armadyl_pendant';
export const STAFF = 'rs:staff_of_armadyl';
export const LEVER = 'rs:lever';
export const ICE_ARROWS = 'rs:ice_arrows';
export const SHINY_KEY = 'rs:shiny_key';
export const LIMPWURT_ROOT = 'rs:limpwurt_root';

/** Lucien at the Flying Horse Inn, and at his house in the forest north of Varrock. */
export const LUCIEN = { atInn: 'rs:lucien:273', atHouse: 'rs:lucien' } as const;
export const WINELDA = 'rs:winelda';
export const WARRIOR = 'rs:fire_warrior_of_lesarkus';
export const GUARDIANS = ['rs:guardian_of_armadyl', 'rs:guardian_of_armadyl:275'];

/** ~obj_gettotal: on them, worn or in the bank. */
export const owns = (player: Player, key: string): boolean =>
    player.inventory.has(key) || player.bank.has(key) || player.isItemEquipped(key);

/** Drawn at 250, as the script has it for each of its boxes. */
export const IN_BOX = { scale: 250 } as const;
