import type { Player } from '@engine/world/actor/player/player';

/**
 * Lost City. Lost City 377's quest_zanaris and the four adventurers of area_lumbridge, with two films of the restored game of August
 * 2007 that show all of it but for the choices nobody takes: ycZSArj7FPE (26 June 2013) and N1KQVyVwFyA (12 March 2013). No film of
 * it from before 2008 has been found. The door of the shed and the ring are as OSRS records them (capture 3173, ticks 6702 to 6716).
 *
 * Stages are Lost City's `zanaris` varp. Its ^zanaris_complete, 6, is the quest's `complete` here.
 */
export const QUEST_ID = 'rs:lost_city';

export const Stage = {
    notStarted: 0,
    /** The Warrior let slip that a leprechaun in a tree knows the way. */
    started: 1,
    /** Shamus told of the shed and the Dramen staff. */
    spokenToShamus: 2,
    spiritDefeated: 3,
    treeChopped: 4,
    staffMade: 5,
} as const;
/** Above every stage of the quest under way. */
const DONE = 6;

export const WARRIOR = 'rs:warrior';
export const ARCHER = 'rs:archer:649';
export const MONK = 'rs:monk:651';
export const WIZARD = 'rs:wizard:652';
export const SHAMUS = 'rs:shamus';
export const TREE_SPIRIT = 'rs:tree_spirit:655';

export const DRAMEN_BRANCH = 'rs:dramen_branch';
export const DRAMEN_STAFF = 'rs:dramen_staff';
export const KNIFE = 'rs:knife';

export const WOODCUTTING_LEVEL = 36;
export const CRAFTING_LEVEL = 31;

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? DONE : Number(quest.progress);
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);
export const isComplete = (player: Player): boolean => stageOf(player) === DONE;
