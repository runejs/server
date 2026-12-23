import type { Player } from '@engine/world/actor/player/player';

/**
 * Enter the Abyss, a miniquest: the Mage of Zamorak in the Wilderness sends the player to Varrock's Chaos Temple, where he asks for
 * the way to the Rune Essence mine. The player carries his scrying orb there by three different wizards, and is given his notes on
 * the Abyss, a small pouch and, from then on, his teleport.
 *
 * Three films of the restored game of August 2007 show it: z7tuuRqRx2Y (10 March 2013), all of it; vpXZGtJhdXk (4 May 2013), with
 * some of the talk afterwards; llaC11RE_G8 (9 August 2013), with the teleport refused. The stages are varp 492's, by which the
 * 435 cache shows him: in Varrock from 1 on (NPC 2260), in the Wilderness with a Teleport option at 4 (2257).
 */
export const QUEST_ID = 'rs:enter_the_abyss';
export const VARP = 492;

export const Stage = {
    notStarted: 0,
    /** Sent to the Chaos Temple. */
    sentToVarrock: 1,
    /** Carrying the scrying orb to the Rune Essence mine. */
    scrying: 2,
    /** He has the full orb, and is to give the reward. */
    orbDelivered: 3,
} as const;
/** The varp's value once it is done (Lost City 377's ^miniquest_abyssal_complete). */
export const COMPLETE = 4;

/** The mage as the cache shows him: in the Wilderness before and after, and in Varrock. */
export const WILDERNESS_MAGE = 'rs:mage_of_zamorak';
export const WILDERNESS_MAGE_AFTER = 'rs:mage_of_zamorak:2259';
export const VARROCK_MAGE = 'rs:mage_of_zamorak:2261';

/** Lost City 377's scrying_orb_empty and scrying_orb_full: the cache draws the first dark, the second lit. */
export const EMPTY_ORB = 'rs:scrying_orb:5519';
export const FULL_ORB = 'rs:scrying_orb';
export const RESEARCH_NOTES = 'rs:abyssal_book';
export const SMALL_POUCH = 'rs:small_pouch';

/** What the miniquest saves besides its stage. */
export interface AbyssState {
    /** The places the orb has been taken to the Rune Essence mine from. */
    scryedFrom?: string[];
    /** The mage has told the player what the Abyss does to those who enter. */
    warned?: boolean;
}

export const stateOf = (player: Player): AbyssState => player.getQuest(QUEST_ID).metadata as AbyssState;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};
