import type { Player } from '@engine/world/actor/player/player';

/**
 * Vampire Slayer as reworked on 7 February 2006: Morgan in Draynor Village, Dr Harlow in Varrock's Blue Moon Inn, the
 * garlic in Morgan's upstairs cupboard, and Count Draynor rising from his coffin in Draynor Manor's basement. The
 * dialogue is 2004scape's (morgan.rs2, harlow.rs2) as OSRS recording 3275 (rune-js-research) and 2009scape's
 * MorganDialogue and DrHarlowDialogue have it after the rework: Harlow drinks in the Blue Moon Inn, not the Jolly Boar.
 * The Count's rising and its timing are the recording's, his rules 2004scape's count_draynor.rs2.
 *
 * Stages are 2004scape's `vampire` varp (quest_vampire.constant) up to Harlow; 2009scape has one more, once the beer
 * is given and the stake handed over, which only its journal tells apart. 2004scape's own 3 is completion, which is
 * the quest's `complete` here.
 */
export const QUEST_ID = 'rs:vampire_slayer';

export const Stage = {
    notStarted: 0,
    /** Morgan asked the player to deal with the vampire. */
    started: 1,
    /** Dr Harlow wants a beer before he says more. */
    spokenToHarlow: 2,
    /** Dr Harlow had his beer and told the player about the stake, the hammer and the garlic (2009scape's 30). */
    toldHowToKill: 3,
} as const;

export const MORGAN = 'rs:morgan';
export const HARLOW = 'rs:dr_harlow';
/** The Count who fights: 757, level 34, Attack. */
export const COUNT = 'rs:count_draynor';
/** The Count lying in his coffin as he rises (3154: size 2, the coffin's own models, no options). */
export const RISING_COUNT = 'rs:count_draynor:3154';

export const STAKE = 'rs:stake';
export const GARLIC = 'rs:garlic';
export const BEER = 'rs:beer';
export const HAMMER = 'rs:hammer';

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

/** Between Morgan's asking and the Count's death. */
export const underWay = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage !== 'complete' && stage >= Stage.started;
};

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);
