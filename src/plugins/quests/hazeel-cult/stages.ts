import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestKey, QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Hazeel Cult, from Lost City 377 (quest_hazeelcult, whole). What must be so, line by line: plans/server/review/hazeel-should-be-so.md. Old
 * School's own words are not to be used: it wrote the quest anew in 2023 (settled, coordinator, 25 December 2026).
 *
 * UNVERIFIED (CQ-118): all but the end on Hazeel's side, which the text of the film NqgES3kGOHI (4 March 2007) has. A film of the rest would
 * settle it.
 *
 * Stages are Lost City's %hazeelcultquest, varp 223. The side taken and how the valves stand, its varps 225 and 224, are read by nothing in the
 * client, and are in the quest's metadata.
 */
export const QUEST_ID = 'rs:hazeel_cult';

export const Stage = {
    notStarted: 0,
    started: 2,
    metClivet: 3,
    /** Has said yes or no to him. */
    tookSide: 4,
    pouredPoison: 5,
    /** Alomone is dead, or has let the player into the plan. */
    didTask: 6,
    /** The armour is given back, or the scroll found. */
    gaveOrFound: 7,
} as const;
export const COMPLETE = 9;

export type Side = 'ceril' | 'hazeel';

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
export const isForHazeel = (player: Player): boolean => player.getQuest(QUEST_ID).metadata.side === 'hazeel';
export const takesSide = (player: Player, side: Side): void => {
    player.getQuest(QUEST_ID).metadata.side = side;
    player.setQuestProgress(QUEST_ID, Stage.tookSide);
};
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: QuestKey): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

export const cultVarps: QuestVarps = quest => [{ varp: 223, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export const POISON = 'rs:poison';
export const SCROLL = 'rs:hazeel_scroll';
export const CHEST_KEY = 'rs:chest_key:2404';
export const ARMOUR = 'rs:carnillean_armour';
export const MARK = 'rs:hazeel_s_mark';
export const COINS = 'rs:coins';

export const CERIL = 'rs:ceril_carnillean';
export const JONES = 'rs:butler_jones';
export const GUARD = 'rs:guard:887';
export const PHILIPE = 'rs:philipe_carnillean';
export const HENRYETA = 'rs:henryeta_carnillean';
export const CLAUS = 'rs:claus_the_chef';
export const CLIVET = 'rs:clivet';
export const CULTIST = 'rs:hazeel_cultist';
export const ALOMONE = 'rs:alomone';
export const HAZEEL = 'rs:hazeel';

/** ~obj_gettotal: on them, worn or in the bank. */
export const owns = (player: Player, key: string): boolean =>
    player.inventory.has(key) || player.bank.has(key) || player.isItemEquipped(key);

export const manOrLady = (player: Player): string => (player.appearance.gender === 0 ? 'man' : 'lady');
