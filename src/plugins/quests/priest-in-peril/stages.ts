import type { Player } from '@engine/world/actor/player/player';

/**
 * Priest in Peril. Lost City 377's quest_priestperil and area_mausoleum are the ground of it; where films differ they win:
 * _YOX1OcqCvI (18 April 2007) shows the whole quest, and Nhgp_fe9Ld4, GBVtthRFDoQ, Tdac7gIa-kA, Cc2zeJUWrKc and rS1LxF6nUdA
 * (February and March 2013) the restored game of August 2007. No film from before November 2006 is known. The questions and their
 * answers: plans/server/review/quests-members.md, PIP-1 to 24.
 *
 * Stages are Lost City's `priestperil` varp (302). Each essence Drezel is given is a stage of its own, 10 to 59; its
 * ^priestperil_complete, 60, is the quest's `complete` here, and its 61, Drezel's warning about Morytania, is
 * {@link PriestState.warned}.
 */
export const QUEST_ID = 'rs:priest_in_peril';
export const VARP = 302;

export const Stage = {
    notStarted: 0,
    /** King Roald asked the player to look in on Drezel. */
    started: 1,
    /** The voices behind the temple's doors want the dog in the mausoleum dead. */
    agreedToKillDog: 2,
    killedDog: 3,
    /** King Roald is furious: the player is to find out what happened at the temple. */
    returnToDrezel: 4,
    /** Drezel, in his cell, wants the key found and something done about the vampire. */
    findKey: 5,
    unlockedCell: 6,
    /** The blessed water is on the coffin. */
    pouredWater: 7,
    /** Drezel is free, and waits by the monuments. */
    meetBelow: 8,
    /** He wants fifty essences: one stage for each, from here to {@link COMPLETE}. */
    bringEssence: 10,
} as const;

/** ^priestperil_complete, which the varp has once it is done. */
export const COMPLETE = 60;
export const ESSENCES = COMPLETE - Stage.bringEssence;

export const KING_ROALD = 'rs:king_roald';
/** Drezel in his cell above the temple, and by the monuments below it. */
export const DREZEL = 'rs:drezel';
export const DREZEL_BELOW = 'rs:drezel:1049';
export const TEMPLE_GUARDIAN = 'rs:temple_guardian';
/** The hooded monk of level 30, the only one with the key. */
export const KEY_MONK = 'rs:monk_of_zamorak:1046';

export const GOLDEN_KEY = 'rs:golden_key';
export const IRON_KEY = 'rs:iron_key';
export const BUCKET = 'rs:bucket';
export const BUCKET_OF_WATER = 'rs:bucket_of_water';
/** Lost City 377's bucket_murkywater, from the well below, and bucket_blessedwater. */
export const MURKY_WATER = 'rs:bucket_of_water:2953';
export const BLESSED_WATER = 'rs:bucket_of_water:2954';
export const WOLFBANE = 'rs:wolfbane';
/** Drezel takes pure essence too (RuneScape wiki, 16 and 22 October 2006). */
export const ESSENCE = ['rs:rune_essence', 'rs:pure_essence'];
export const NOTED_ESSENCE = ['rs:rune_essence:noted', 'rs:pure_essence:noted'];

/** What the quest saves besides its stage. */
export interface PriestState {
    /** Which monument holds which gift, 0 to 6, drawn the first time the player touches one. */
    layout?: number;
    /** The gifts the player has taken, by their place in monuments.ts's list. */
    taken?: number[];
    /** Drezel has warned the player of Morytania, and lets them through his barrier. */
    warned?: boolean;
}

export const stateOf = (player: Player): PriestState => player.getQuest(QUEST_ID).metadata as PriestState;

/** The stage as the varp has it: {@link COMPLETE} once done. */
export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

export const nothingInteresting = (player: Player): void => {
    void player.sendMessage('Nothing interesting happens.');
};
