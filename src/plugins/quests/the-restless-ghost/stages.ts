import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The Restless Ghost as reworked on 22 May 2006. Stages are 2004scape's `prieststart` varp (quest_priest.constant);
 * the dialogue and objects are the rework's: the OSRS wiki's Transcript:The Restless Ghost, recordings 1858 and 101
 * (rune-js-research) for Father Aereck after the quest and Father Urhney, and the 435 cache's objects.
 */
export const QUEST_ID = 'rs:the_restless_ghost';

export const Stage = {
    notStarted: 0,
    started: 1,
    /** Father Urhney gave the amulet of ghostspeak. */
    spokenUrhney: 2,
    /** The ghost told the player about its skull. */
    spokenGhost: 3,
    /** The player took the skull from the altar. */
    obtainedSkull: 4,
} as const;

export const AMULET = 'rs:ghostspeak_amulet';
export const SKULL = 'rs:ghosts_skull';

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const pastStage = (player: Player, stage: number): boolean => {
    const at = stageOf(player);
    return at === 'complete' || at >= stage;
};

/** Whether the player has an item anywhere: carried, worn or banked (2004scape's `obj_gettotal`, with what is worn). */
export const ownsAnywhere = (player: Player, itemKey: string): boolean =>
    player.inventory.has(itemKey) || player.bank.has(itemKey) || player.isItemEquipped(itemKey);

/**
 * The three objects the rework shows differently once the skull is taken and once it is back, all bits of varp 728 in
 * the 435 cache: varbit 2128 hides the skeleton lying in the altar's corner (it has come to life), 2130 empties the
 * altar of its skull (15050 → 15051), 2129 puts the skull back into the open coffin (15052 → 15053). Once the quest is
 * done the skeleton lies there again: all 168 of our OSRS recordings from ordinary worlds have its bit down (NS-84).
 */
export const restlessGhostVarps: QuestVarps = quest => {
    const done = quest.complete;
    const skullTaken = done || (typeof quest.progress === 'number' && quest.progress >= Stage.obtainedSkull);
    return [
        { varbit: 2128, value: skullTaken && !done ? 1 : 0 },
        { varbit: 2130, value: skullTaken ? 1 : 0 },
        { varbit: 2129, value: done ? 1 : 0 },
    ];
};
