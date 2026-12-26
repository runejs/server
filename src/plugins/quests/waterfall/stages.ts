import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Waterfall Quest. Lost City 377's quest_waterfall is the ground of it, corrected by the chatbox of a film of 18 March 2007 (D80JSlBEC6I), which
 * plays nearly the whole quest, and by what TSPS wrote down of its own recording. What must be so, line by line:
 * plans/server/review/waterfall-should-be-so.md.
 *
 * Stages are Jagex's varp 65, which is 10 once the quest is done.
 */
export const QUEST_ID = 'rs:waterfall_quest';
const VARP = 65;
const COMPLETE = 10;

export const Stage = {
    notStarted: 0,
    started: 1,
    spokenToHudon: 2,
    /** The book on Baxtorian opened. */
    readBook: 3,
    enteredTomb: 4,
    enteredFalls: 5,
    /** Through the upper door, to the six pillars. */
    enteredPillars: 6,
    /** Glarial has her amulet, and the ground is raised. */
    placedAmulet: 8,
} as const;

/** What the quest saves besides its stage. Lost City keeps both in varp 66, in an order of its own; nothing in our cache reads it. */
export interface FallsState {
    /** Golrie has his key back, and has locked himself in. */
    golrieHasKey: boolean;
    /** The runes on the pillars, as `pillar:rune`. */
    runes: string[];
}

const UNTOUCHED: FallsState = { golrieHasKey: false, runes: [] };

export const stateOf = (player: Player): FallsState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });

export const update = (player: Player, changes: Partial<FallsState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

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

export const fallsVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export const BOOK = 'rs:book_on_baxtorian';
export const GOLRIES_KEY = 'rs:a_key';
export const PEBBLE = 'rs:glarial_s_pebble';
export const AMULET = 'rs:glarial_s_amulet';
export const URN = 'rs:glarial_s_urn';
export const EMPTY_URN = 'rs:glarial_s_urn:297';
export const FALLS_KEY = 'rs:a_key:298';
export const ROPE = 'rs:rope';

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);
