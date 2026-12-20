import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The Knight's Sword, which was not reworked before 2007: 2004scape's quest_squire and the NPC scripts (squire,
 * reldo, thurgo, sir_vyvin) and cupboards.rs2 for the logic, the dialogue and the moods; 2009scape's TheKnightsSword
 * for the journal, which 2004scape has none of.
 *
 * Stages are 2004scape's `squire` varp (quest_squire.constant). Its ^squire_complete, 7, is the quest's `complete`
 * here.
 */
export const QUEST_ID = 'rs:the_knights_sword';

export const Stage = {
    notStarted: 0,
    /** The squire asked the player to find the Imcando dwarves, and sent them to Reldo. */
    started: 1,
    /** Reldo told of the Imcando near the Asgarnian cliffs, and their love of redberry pie. */
    spokenReldo: 2,
    /** Thurgo ate the pie. */
    givenPie: 3,
    /** Thurgo needs a picture of the sword. */
    spokenThurgo: 4,
    /** The squire told of the portrait in Sir Vyvin's cupboard. */
    lookingPortrait: 5,
    /** Thurgo has the portrait and wants a blurite ore and two iron bars. */
    lookingBlurite: 6,
} as const;

export const SQUIRE = 'rs:squire';
export const THURGO = 'rs:thurgo';
export const SIR_VYVIN = 'rs:sir_vyvin';
/**
 * Reldo as the click resolves him: the world's Reldo is 647, a nameless multi-NPC whose varbit 1036 picks 2661 (at
 * 0, as every player has it) or 2660.
 */
export const RELDO = ['rs:reldo:2661', 'rs:reldo'];

/** The whole pie (2325): a half (2333) does not do. */
export const REDBERRY_PIE = 'rs:redberry_pie:0';
export const PORTRAIT = 'rs:portrait';
export const BLURITE_SWORD = 'rs:blurite_sword';
export const BLURITE_ORE = 'rs:blurite_ore';
export const IRON_BAR = 'rs:iron_bar';

/** Thurgo's price for the sword. */
export const IRON_BARS_NEEDED = 2;

/** How long an item that did not fit the inventory lies on the ground for its owner. */
const DROPPED_TICKS = 300;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** From the stage given on, completion included. */
export const reachedStage = (player: Player, stage: number): boolean => {
    const at = stageOf(player);
    return at === 'complete' || at >= stage;
};

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

/** Carried or banked, as 2004scape's inv_total(inv) and inv_total(bank) together. */
export const owns = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.bank.has(itemKey);

/** Gives an item, or puts it on the ground under the player for them when the inventory is full. */
export const giveOrDrop = (player: Player, itemKey: string): void => {
    if (!player.giveItem(itemKey)) {
        player.instance.spawnWorldItem({ itemId: gameId(itemKey), amount: 1 }, player.position.copy(), {
            owner: player,
            expires: DROPPED_TICKS,
        });
    }
};
