import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Romeo & Juliet as reworked on 7 March 2006. Stages are 2004scape's `rjquest` varp (144); the dialogue is
 * 2009scape's (RJCutscenePlugin, JulietDialogue, FatherLawrenceDialogue, ApothecaryDialogue), with the OSRS wiki's
 * transcript where 2009scape is broken, silent or a placeholder, and the OSRS spelling for 2009scape's typos.
 */
export const QUEST_ID = 'rs:romeo_and_juliet';

/**
 * Juliet as the world has her: the rework's 3323 (juliet_multi_visible, nameless, shown as Juliet by quest state),
 * where Lost City 377's map puts her, and 637, the Juliet of 2004's map.
 */
export const JULIETS = ['rs:unnamed_3323', 'rs:juliet'];

export const Stage = {
    notStarted: 0,
    /** Agreed to find Juliet for Romeo. */
    spokenRomeo: 10,
    /** Juliet gave the message. */
    spokenJuliet: 20,
    /** Romeo read the message and sent the player to Father Lawrence. */
    passedMessage: 30,
    /** Father Lawrence suggested the Cadava potion. */
    spokenFather: 40,
    /**
     * The Apothecary wants Cadava berries. 2009scape's next stage, "potion made", is this stage with the potion
     * carried: 2004scape has no stage for it and every 2009scape branch on it checks for the potion anyway.
     */
    spokenApothecary: 50,
    /** Juliet drank the potion and lies in the crypt. */
    julietCrypt: 60,
} as const;

export const MESSAGE = 'rs:message';
export const CADAVA_BERRIES = 'rs:cadava_berries';
export const CADAVA_POTION = 'rs:cadava_potion';

/** How long an item that did not fit the inventory lies on the ground for its owner. */
const DROPPED_TICKS = 300;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

export const carriesOrBanks = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.bank.has(itemKey);

/** Gives an item, or puts it on the ground at `where` for the player when the inventory is full (2009scape's). */
export const giveOrDrop = (player: Player, itemKey: string, where: Position): void => {
    if (!player.giveItem(itemKey)) {
        player.instance.spawnWorldItem(gameId(itemKey), where.copy(), { owner: player, expires: DROPPED_TICKS });
    }
};
