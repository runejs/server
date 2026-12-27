import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';

/**
 * Witch's House, from Lost City 377 (quest_ball, and boy.rs2). What must be so, line by line: plans/server/review/witchs-house-should-be-so.md.
 *
 * UNVERIFIED (CQ-114): the talk, how Nora sees and what she does, every time in ticks and the journal: no film is here and no recording has it.
 * Either would settle it.
 *
 * Stages are Lost City's %ballquest, varp 226.
 */
export const QUEST_ID = 'rs:witchs_house';

export const Stage = {
    notStarted: 0,
    started: 1,
    foundMagnet: 2,
    /** The back door is open to the player. */
    unlockedBackDoor: 3,
    /** Has read the diary since: Nora sends whoever she catches no further back than out of the garden. */
    readDiary: 5,
    beatExperiment: 6,
} as const;
const COMPLETE = 7;

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
export const isUnderWay = (player: Player): boolean => stageOf(player) > Stage.notStarted && !isDone(player);
/** At any time since the quest began: whoever reads it before the back door is open knows of the fountain too. */
export const knowsDiary = (player: Player): boolean =>
    stageOf(player) >= Stage.readDiary || !!player.getQuest(QUEST_ID).metadata.hasReadDiary;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

export const ballVarps: QuestVarps = quest => [{ varp: 226, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export const BALL = 'rs:ball';
export const DIARY = 'rs:diary';
export const DOOR_KEY = 'rs:door_key';
export const MAGNET = 'rs:magnet';
export const SHED_KEY = 'rs:key:2411';
export const CHEESE = 'rs:cheese';
export const GLOVES = 'rs:leather_gloves';
export const NORA = 'rs:nora_t_hagg';
export const MOUSE = 'rs:mouse';

/** The wooden shed in the garden. */
export const SHED: Area = { x: 2934, y: 3459, w: 4, h: 9 };

/** Whether the player has one, in the pack or in the bank. */
export const owns = (player: Player, key: string): boolean => player.inventory.has(key) || player.bank.has(key);
