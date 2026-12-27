import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Clock Tower, from Lost City 377 (quest_cog, whole). What must be so, line by line: plans/server/review/quest-clock-tower.md.
 *
 * UNVERIFIED (MF-193): the words and faces, how long levers and cage stand, the ticks of the rats' end and the journal. No recording goes into
 * the cellars, and no film of it is here. The film GDjqN0m__JM (Jagex's restored August 2007 game) would settle nearly all.
 *
 * Stages are the low four bits of varp 10: one when asked, one more for each cog that is placed, eight when done. The fifth bit says that the
 * rats are poisoned. Which cogs are placed, and that the black one is cool, nothing in the client reads.
 */
export const QUEST_ID = 'rs:clock_tower';
const VARP = 10;
const COMPLETE = 8;
const RATS_POISONED = 1 << 4;

export const Stage = {
    notStarted: 0,
    looksForCogs: 1,
    placedOne: 2,
    placedTwo: 3,
    placedThree: 4,
    placedAll: 5,
} as const;

export const COGS = ['blue', 'black', 'white', 'red'] as const;
export type Cog = (typeof COGS)[number];
export const cogItem = (cog: Cog): string => `rs:${cog}_cog`;

/** What the quest saves besides its stage. */
export interface TowerState {
    placed: Cog[];
    /** The black cog has been cooled down: any other will be cool too. */
    isCooled: boolean;
    ratsPoisoned: boolean;
}
const UNTOUCHED: TowerState = { placed: [], isCooled: false, ratsPoisoned: false };

export const stateOf = (player: Player): TowerState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<TowerState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

/** Asked by Brother Kojo, and agreed. */
export const begins = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted) {
        player.setQuestProgress(QUEST_ID, Stage.looksForCogs);
    }
};

/** One more cog on its spindle. */
export const places = (player: Player, cog: Cog): void => {
    const placed = [...stateOf(player).placed, cog];
    update(player, { placed });
    if (!isDone(player)) {
        player.setQuestProgress(QUEST_ID, Stage.looksForCogs + placed.length);
    }
};

export const clockVarps: QuestVarps = quest => [
    { varp: VARP, value: (quest.complete ? COMPLETE : Number(quest.progress)) | (quest.metadata.ratsPoisoned ? RATS_POISONED : 0) },
];
