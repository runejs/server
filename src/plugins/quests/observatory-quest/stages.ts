import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Observatory Quest as it was before Jagex reworked it on 17 July 2007, which is the one our cache has: Lost City 377's quest_itgronigen, held against
 * Jagex's manual (article 1819, 2 November 2006), tip.it (30 July 2006) and the RuneScape wiki's guide of 22 February 2007. What must be so, line by
 * line: plans/server/review/quest-observatory-quest.md, and research's page beside it.
 *
 * UNVERIFIED (MF-198): the words, which are RuneScape Classic's with mended grammar by their author's own word; all faces and ticks, and the
 * journal. No recording has any of it. A film of the quest from before 17 July 2007 would settle most of it.
 *
 * Stages are varp 112. Lost City's own varps for the keep's gate and the ghost's mould are read by nothing in the client, and are in the quest's
 * metadata.
 */
export const QUEST_ID = 'rs:observatory_quest';
const VARP = 112;

export const Stage = {
    notStarted: 0,
    needsPlanks: 1,
    needsBronze: 2,
    needsGlass: 3,
    needsMould: 4,
    needsLens: 5,
    mayLook: 6,
} as const;
const COMPLETE = 7;
const HAD_WINE = 8;

/** What the quest saves besides its stage. */
export interface ObservatoryState {
    /** The keep's gate has taken the key, and is open to them for good. */
    gateIsOpen: boolean;
    /** The sign they saw last, before the professor spoke of it. */
    sign: string | null;
    hadWine: boolean;
    /** Scorpius has given them his mould once. */
    hadUnholyMould: boolean;
}
const UNTOUCHED: ObservatoryState = { gateIsOpen: false, sign: null, hadWine: false, hadUnholyMould: false };

export const stateOf = (player: Player): ObservatoryState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<ObservatoryState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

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

export const observatoryVarps: QuestVarps = quest => [
    { varp: VARP, value: quest.complete ? (quest.metadata.hadWine ? HAD_WINE : COMPLETE) : Number(quest.progress) },
];

export const PLANK = 'rs:plank';
export const PLANKS_NEEDED = 3;
export const BRONZE = 'rs:bronze_bar';
export const GLASS = 'rs:molten_glass';
export const MOULD = 'rs:lens_mould';
export const LENS = 'rs:lens';
export const KEEP_KEY = 'rs:keep_key';

export const owns = (player: Player, key: string): boolean => player.inventory.has(key) || player.bank.has(key);
