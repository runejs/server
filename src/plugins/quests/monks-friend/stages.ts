import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Monk's Friend, from Lost City 377 (quest_drunkmonk, with brother_omad, brother_cedric and ardounge_monk). What must be so, line by line:
 * plans/server/review/monks-friend-should-be-so.md.
 *
 * UNVERIFIED (CQ-115): the talk, the party, the ladder and the journal: no film is here and no recording has it. Either would settle it.
 *
 * Stages are Lost City's %drunkmonkquest, varp 30.
 */
export const QUEST_ID = 'rs:monks_friend';

export const Stage = {
    notStarted: 0,
    looksForBlanket: 10,
    returnedBlanket: 20,
    looksForCedric: 30,
    findsWater: 40,
    gaveWater: 50,
    findsWood: 60,
    cartIsMended: 70,
} as const;
const COMPLETE = 80;

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

export const monkVarps: QuestVarps = quest => [{ varp: 30, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export const OMAD = 'rs:brother_omad';
export const CEDRIC = 'rs:brother_cedric';
/** The monks of this monastery, not of any other. */
export const MONK = 'rs:monk:281';

export const BLANKET = 'rs:child_s_blanket';
export const JUG_OF_WATER = 'rs:jug_of_water';
export const LOGS = 'rs:logs';
export const LAW_RUNE = 'rs:law_rune';

/** ~objbox(…, 250, 0, ^objbox_height) and with half of it: how far down the box the thing stands. */
export const IN_BOX = {
    low: { scale: 250, y: 32 },
    middle: { scale: 250, y: 16 },
    high: { scale: 250 },
} as const;
