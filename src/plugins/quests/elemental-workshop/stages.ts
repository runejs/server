import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Elemental Workshop I as Jagex reworked it on 2 October 2006, which is the one our cache has: the machines by its varbits, rocks that are
 * people, and a slashed book. The words are both wikis' transcripts where they agree, and Lost City 377's, whose script is the quest before the
 * rework, for what the rework left alone; what one may do with which, the RuneScape wiki's pages of 2007. What must be so, line by line:
 * plans/server/review/quest-elemental-workshop.md, and research's page beside it.
 *
 * UNVERIFIED (MF-197): those words, but for the lines Lost City has too; the ticks of all handwork; how a rock gets up and lies down again; where
 * the bowl is, and the journal. The film 3_KOiy-ZK4c would settle most of it.
 *
 * All of it is varp 299, by Jagex's names of its bits: each machine is each player's own.
 */
export const QUEST_ID = 'rs:elemental_workshop_i';
const VARP = 299;

export const Stage = { notStarted: 0, started: 1 } as const;

/** What the quest saves besides its stage. */
export interface WorkshopState {
    /** The book is cut, and the key found. */
    foundKey: boolean;
    /** The water's two controls, west and east, green or red. */
    west: boolean;
    east: boolean;
    wheelTurns: boolean;
    bellowsMended: boolean;
    furnaceLit: boolean;
    bellowsPump: boolean;
    beenDown: boolean;
    foundLeather: boolean;
    /** Nothing in the client tells of this one. */
    foundNeedle: boolean;
}
const UNTOUCHED: WorkshopState = {
    foundKey: false,
    west: false,
    east: false,
    wheelTurns: false,
    bellowsMended: false,
    furnaceLit: false,
    bellowsPump: false,
    beenDown: false,
    foundLeather: false,
    foundNeedle: false,
};

const READ = 1;
const FINISHED = 20;
const BITS: Partial<Record<keyof WorkshopState, number>> = {
    foundKey: 2,
    west: 3,
    east: 4,
    wheelTurns: 5,
    bellowsMended: 6,
    furnaceLit: 7,
    bellowsPump: 9,
    beenDown: 13,
    foundLeather: 14,
};

export const stateOf = (player: Player): WorkshopState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<WorkshopState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

const progressOf = (player: Player) => questProgressOf(player, QUEST_ID);
export const hasBegun = (player: Player): boolean => progressOf(player) !== Stage.notStarted;
export const isDone = (player: Player): boolean => progressOf(player) === 'complete';

/** The book read: that is all there is to beginning. */
export const begins = (player: Player): void => {
    if (!hasBegun(player)) {
        player.setQuestProgress(QUEST_ID, Stage.started);
    }
};

export const workshopVarps: QuestVarps = quest => {
    const state = { ...UNTOUCHED, ...quest.metadata };
    const bits = (Object.keys(BITS) as (keyof WorkshopState)[]).filter(key => state[key]).map(key => BITS[key]!);
    if (quest.complete || quest.progress !== Stage.notStarted) {
        bits.push(READ);
    }
    if (quest.complete) {
        bits.push(FINISHED);
    }
    return [{ varp: VARP, value: bits.reduce((value, bit) => value | (1 << bit), 0) }];
};

export const BATTERED_BOOK = 'rs:battered_book';
export const SLASHED_BOOK = 'rs:slashed_book';
export const KEY = 'rs:battered_key';
export const BOWL = 'rs:a_stone_bowl';
export const BOWL_OF_LAVA = 'rs:a_stone_bowl:2889';
export const ORE = 'rs:elemental_ore';
export const METAL = 'rs:elemental_metal';
export const SHIELD = 'rs:elemental_shield';
export const NEEDLE = 'rs:needle';
export const LEATHER = 'rs:leather';
export const THREAD = 'rs:thread';
export const COAL = 'rs:coal';
export const HAMMER = 'rs:hammer';
