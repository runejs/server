import type { Player } from '@engine/world/actor/player/player';

/**
 * Druidic Ritual, which was not reworked before 2007: Kaqemeex at the stone circle north of Taverley sends the player
 * to Sanfew upstairs in the village, who wants four raw meats dipped in the Cauldron of Thunder in Taverley Dungeon;
 * the meats go to Sanfew and Kaqemeex teaches the player Herblore. The scripts are 2004scape's (kaqemeex.rs2,
 * sanfew.rs2, quest_druid.rs2, prison_doors.rs2; Lost City 377's copies are the same 2004 carry-overs, Sanfew's
 * greeting order aside), the journal Lost City 377's druid_journal.rs2 (from OSRS and a recording of October 2007),
 * and the OSRS wiki's transcript where it words a shared line differently.
 *
 * Stages are 2004scape's `druidquest` varp (quest_druid.constant). Its ^druid_complete is the quest's `complete` here.
 */
export const QUEST_ID = 'rs:druidic_ritual';

export const Stage = {
    notStarted: 0,
    /** Kaqemeex asked the player to help with the purification ritual, and sent them to Sanfew. */
    started: 1,
    /** Sanfew asked for the four meats, each dipped in the Cauldron of Thunder. */
    spokenToSanfew: 2,
    /** Sanfew has the enchanted meats; Kaqemeex is to give the reward. */
    givenIngredients: 3,
} as const;

export const KAQEMEEX = 'rs:kaqemeex';
export const SANFEW = 'rs:sanfew';
/** 453: level 19, Attack; what the suits of armour beside the cauldron's prison doors come to life as. */
export const SUIT_OF_ARMOUR = 'rs:suit_of_armour';

/** Each raw meat and what the Cauldron of Thunder makes of it (quest_druid.rs2's [oplocu,cauldron_of_thunder]). */
export const MEATS = [
    { raw: 'rs:raw_rat_meat', enchanted: 'rs:enchanted_rat', name: 'raw rat meat' },
    { raw: 'rs:raw_beef', enchanted: 'rs:enchanted_beef', name: 'raw beef' },
    { raw: 'rs:raw_bear_meat', enchanted: 'rs:enchanted_bear', name: 'raw bear meat' },
    { raw: 'rs:raw_chicken', enchanted: 'rs:enchanted_chicken', name: 'raw chicken' },
] as const;

export const RAW_MEATS = MEATS.map(meat => meat.raw);
export const ENCHANTED_MEATS = MEATS.map(meat => meat.enchanted);

/** The herb on the completion scroll (2004scape's marentill, at zoom 220). */
export const MARRENTILL = 'rs:marrentill';

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

/** Sanfew takes the meats only all four at once (inv_total of each above 0). */
export const hasAllEnchantedMeats = (carries: (itemKey: string) => boolean): boolean => ENCHANTED_MEATS.every(carries);
