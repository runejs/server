import type { Player } from '@engine/world/actor/player/player';

/**
 * Rune Mysteries as 2004scape has it (quest_runemysteries.constant; the quest was not reworked before 2007, so its
 * dialogue stands). The stages are its `runemysteries` varp.
 */
export const QUEST_ID = 'rs:rune_mysteries';

export const Stage = {
    notStarted: 0,
    /** The Duke gave the air talisman. */
    started: 1,
    /** Sedridor took the talisman. */
    givenTalisman: 2,
    /** Sedridor gave the research package. */
    receivedPackage: 3,
    /** Aubury took the package. */
    givenPackage: 4,
    /** Aubury gave his research notes. */
    receivedNotes: 5,
} as const;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

/** Whether the player has an item anywhere they keep things: 2004scape's `obj_gettotal` (inventory and bank). */
export const ownsAnywhere = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.bank.has(itemKey);
