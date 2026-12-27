import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Spirits of the Elid. No script of its time has it: it is built from two recordings, the whole quest (OSRS 1788, t4769 to t5542) and the spirits' talk after it
 * (OSRS 3023, t965 to t2025), and from Jagex's manual (2251, 2 November 2006) for what it asks for and gives.
 *
 * The stages are the game's own, varbit 1444, each in the tick it was recorded in.
 */
export const QUEST_ID = 'rs:spirits_of_the_elid';

export const Stage = {
    notStarted: 0,
    /** The mayor has told of the curse. */
    started: 10,
    /** Ghaslor has handed over the ballad. */
    hasBallad: 20,
    /** Down the rope at the river's root. */
    inTheCaves: 25,
    /** The door that only opens to the robes of Elidinis. */
    robedDoorOpen: 27,
    /** Through the last door, to the lake. */
    atTheLake: 30,
    /** The spirits have said why, and what the town lacks. */
    heardTheSpirits: 35,
    /** The mayor has said where the statuette went. */
    knowsOfTheCrevice: 40,
    /** The genie wants the mayor's sole for it. */
    dealt: 50,
    hasStatuette: 55,
} as const;
const COMPLETE = 60;

/** What the quest saves besides its stage: the golems beaten and the channels cleared, a bit each. */
export interface ElidState {
    blackGolem: boolean;
    whiteGolem: boolean;
    greyGolem: boolean;
    miningChannel: boolean;
    thievingChannel: boolean;
    rangingChannel: boolean;
}
const UNTOUCHED: ElidState = {
    blackGolem: false,
    whiteGolem: false,
    greyGolem: false,
    miningChannel: false,
    thievingChannel: false,
    rangingChannel: false,
};

export const stateOf = (player: Player): ElidState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });

export const elidVarps: QuestVarps = quest => {
    const state: ElidState = { ...UNTOUCHED, ...quest.metadata };
    return [
        { varbit: 1444, value: quest.complete ? COMPLETE : Number(quest.progress) },
        { varbit: 1446, value: Number(state.blackGolem) },
        { varbit: 1447, value: Number(state.whiteGolem) },
        { varbit: 1448, value: Number(state.greyGolem) },
        { varbit: 1449, value: Number(state.miningChannel) },
        { varbit: 1450, value: Number(state.thievingChannel) },
        { varbit: 1451, value: Number(state.rangingChannel) },
    ];
};

export const update = (player: Player, changes: Partial<ElidState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const isDone = (player: Player): boolean => player.getQuest(QUEST_ID).complete;
export const stageOf = (player: Player): number => (isDone(player) ? COMPLETE : Number(player.getQuest(QUEST_ID).progress));

/** Never back: some of it can be done over again. */
export const reaches = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const BALLAD = 'rs:ballad';
export const ROBE_TOP = 'rs:robe_of_elidinis';
export const ROBE_BOTTOMS = 'rs:robe_of_elidinis:6787';
export const TORN_TOP = 'rs:torn_robe';
export const TORN_BOTTOMS = 'rs:torn_robe:6789';
export const SHOES = 'rs:shoes';
export const KNIFE = 'rs:knife';
export const SOLE = 'rs:sole';
export const STATUETTE = 'rs:statuette:6785';
export const ANCESTRAL_KEY = 'rs:ancestral_key';
export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);
