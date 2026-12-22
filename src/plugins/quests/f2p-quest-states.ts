import { questMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The quest states that the free-to-play travel reads (the Karamja ship, the Al Kharid toll gate), one check each, so
 * the quests can change how they keep their stages without touching travel.
 *
 * The stages are 2004Scape's varp values for each quest, as its scripts compare them. A quest the server has not
 * built is not reached: no one is a friend of Al-Kharid before Prince Ali can be rescued.
 */

const PRINCE_ALI_RESCUE = 'rs:prince_ali_rescue';
const PIRATES_TREASURE = 'rs:pirates_treasure';
const DRAGON_SLAYER = 'rs:dragon_slayer';

/** ^prince_saved: Prince Ali is out of the jail. */
const PRINCE_SAVED = 100;
/** Pirate's Treasure 2: Redbeard Frank has his rum, and the player is known on Karamja. */
const HUNT_RUM_HANDED_OVER = 2;
/** ^quest_dragon_spoken_to_oziach and ^dragon_complete. */
const DRAGON_SPOKEN_TO_OZIACH = 2;
const DRAGON_COMPLETE = 10;

/** The player's stage in a quest the server has built: a number, or `complete`; null for one it has not. */
const stageOf = (player: Player, questId: string): number | 'complete' | null => {
    if (!questMap[questId]) {
        return null;
    }
    const quest = player.quests.find(entry => entry.questId === questId);
    if (!quest) {
        return 0;
    }
    return quest.complete ? 'complete' : quest.progress;
};

const reached = (player: Player, questId: string, stage: number): boolean => {
    const at = stageOf(player, questId);
    return at === 'complete' || (at !== null && at >= stage);
};

/** A friend of Al-Kharid, who passes the toll gate for free: Prince Ali is saved (%princequest >= ^prince_saved). */
export const isFriendOfAlKharid = (player: Player): boolean => reached(player, PRINCE_ALI_RESCUE, PRINCE_SAVED);

/**
 * Known to Karamja's customs officer as a plantation worker, so not searched (Lost City 377: %hunt >= 2).
 *
 * UNVERIFIED (SA-5): from when. The OSRS wiki's transcript has it only once Pirate's Treasure is done. A video of 2005-07 of the
 * officer during the quest would settle it.
 */
export const worksAtThePlantation = (player: Player): boolean => reached(player, PIRATES_TREASURE, HUNT_RUM_HANDED_OVER);

/**
 * May use Pay-fare on the ship to and from Karamja: a reward of Pirate's Treasure, complete ("access to the Pay-fare
 * option to travel to and from Karamja", 2009scape's quest journal; OSRS's reward the same).
 */
export const paysFareToKaramja = (player: Player): boolean => stageOf(player, PIRATES_TREASURE) === 'complete';

/** On the way to Crandor: Oziach has been spoken to and the dragon is not yet slain. */
export const isBoundForCrandor = (player: Player): boolean => {
    const at = stageOf(player, DRAGON_SLAYER);
    return at !== null && at !== 'complete' && at >= DRAGON_SPOKEN_TO_OZIACH && at < DRAGON_COMPLETE;
};
