import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Family Crest. Lost City 377's quest_crest is the ground of it, which has its lines and its journal from some ten films; with it go tip.it's
 * guide of 7 August 2006 and the chatbox of a film of 30 December 2006 (AKFPNpw2ROQ), which shows Chronozon and the end. Nobody has recorded
 * it. What must be so, line by line: plans/server/review/family-crest-should-be-so.md.
 *
 * Stages are Jagex's varp 148, which is 11 once the quest is done.
 */
export const QUEST_ID = 'rs:family_crest';
const VARP = 148;
const COMPLETE = 11;

export const Stage = {
    notStarted: 0,
    spokenToDimintheis: 1,
    /** Caleb wants five fish. */
    spokenToCaleb: 2,
    hasCalebsPiece: 3,
    /** Avan is in the desert, somewhere. */
    toldOfAvan: 4,
    spokenToGemTrader: 5,
    /** Avan wants a ring and a necklace of perfect gold. */
    spokenToAvan: 6,
    spokenToBoot: 7,
    hasAvansPiece: 8,
    /** Johnathon is poisoned. */
    spokenToJohnathon: 9,
    /** Cured, he has told of Chronozon. */
    curedJohnathon: 10,
} as const;

export const BLASTS = ['wind', 'water', 'earth', 'fire'] as const;
export type Blast = (typeof BLASTS)[number];

export type Skill = 'cooking' | 'goldsmithing' | 'chaos';

/** What the quest saves besides its stage. */
export interface CrestState {
    /** The blasts that have hit Chronozon. */
    blasts: Blast[];
    /** The levers of the mine that are up. */
    northRoomUp: boolean;
    northUp: boolean;
    southUp: boolean;
    /** What the brothers have made of the gauntlets; nothing yet while they are steel. */
    gauntlets: Skill | null;
    /** Whether the pieces this player has are from after each brother was given his own to hand out (pieces.ts). */
    piecesAreRight: boolean;
}

const UNTOUCHED: CrestState = { blasts: [], northRoomUp: false, northUp: false, southUp: false, gauntlets: null, piecesAreRight: false };

export const stateOf = (player: Player): CrestState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });

export const update = (player: Player, changes: Partial<CrestState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

export const crestVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];

/**
 * The three pieces, all "Crest part": 780 is Caleb's, 779 Avan's, by both wikis and by Jagex's own names for them (`caleb_crest`, `avan_crest`).
 * Lost City has those names and hands the two out crosswise.
 */
export const Piece = { caleb: 'rs:crest_part:780', avan: 'rs:crest_part', johnathon: 'rs:crest_part:781' } as const;
export const PIECES: string[] = Object.values(Piece);
export const CREST = 'rs:family_crest';
export const PERFECT_RING = 'rs:perfect_ring';
export const PERFECT_NECKLACE = 'rs:perfect_necklace';

export const STEEL_GAUNTLETS = 'rs:steel_gauntlets';
export const GAUNTLETS: Record<Skill, string> = {
    cooking: 'rs:cooking_gauntlets',
    goldsmithing: 'rs:goldsmith_gauntlet',
    chaos: 'rs:chaos_gauntlets',
};
export const ALL_GAUNTLETS: string[] = [STEEL_GAUNTLETS, ...Object.values(GAUNTLETS)];

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);
export const carriesOrBanks = (player: Player, itemKey: string): boolean => carries(player, itemKey) || player.bank.has(itemKey);
