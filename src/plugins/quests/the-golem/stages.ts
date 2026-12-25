import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The Golem. Lost City 377's quest_golem is the ground of it, corrected by two recordings of the whole quest (OSRS 3333, ticks 365 to
 * 1262, and 1788, ticks 4035 to 4404) and by the chatbox of a film of 22 December 2007 (TvalMDEfVFE), which has older words than the
 * recordings. What must be so, line by line: plans/server/review/golem-should-be-so.md.
 *
 * Stages are Lost City's golem_a (varbit 346), which is 10 once the quest is done.
 */
export const QUEST_ID = 'rs:the_golem';

export const Stage = {
    notStarted: 0,
    /** The golem wants to be repaired. */
    started: 1,
    /** Four pieces of clay on, he wants the portal opened. */
    repaired: 2,
    /** The player knows that the missing statuette is in the museum. */
    knowsOfStatuette: 3,
    /** It stands in its alcove again. */
    statuetteInserted: 4,
    doorOpen: 5,
    /** The player has seen the demon's skeleton. */
    enteredPortal: 6,
    /** The golem has been told, and does not believe it. */
    toldGolem: 7,
} as const;

const COMPLETE = 10;

/** golem_b, varbit 347: what the letter in the ruins leads to. */
export const Trail = {
    none: 0,
    readLetter: 1,
    askedElissa: 2,
    readNotes: 3,
} as const;

export const CLAY_PIECES = 4;

/** What the quest saves besides its stage, each a part of varp 437 the client draws by. */
export interface GolemState {
    trail: number;
    /** Pieces of clay on the golem, up to four: how whole he looks. */
    clay: number;
    /** The statuettes a, b and c: 0 faces right, 1 left. */
    a: number;
    b: number;
    c: number;
    /** The missing one: 0 not there, 1 faces left, 2 right. */
    d: number;
    /** The throne's gems are taken. */
    gems: boolean;
    /** The museum's case is empty. */
    statuetteTaken: boolean;
    seenBelow: boolean;
}

const UNTOUCHED: GolemState = { trail: Trail.none, clay: 0, a: 0, b: 0, c: 0, d: 0, gems: false, statuetteTaken: false, seenBelow: false };

/** Whose golem stands with his skull open: for some seconds, so not saved. */
const headOpen = new WeakSet<Player>();

export const stateOf = (player: Player): GolemState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });

export const golemVarps: QuestVarps = (quest, player) => {
    const state: GolemState = { ...UNTOUCHED, ...quest.metadata };
    return [
        { varbit: 346, value: quest.complete ? COMPLETE : Number(quest.progress) },
        { varbit: 347, value: state.trail },
        { varbit: 348, value: state.clay },
        { varbit: 349, value: state.a },
        { varbit: 350, value: state.b },
        { varbit: 351, value: state.c },
        { varbit: 352, value: state.d },
        { varbit: 353, value: headOpen.has(player) ? 1 : 0 },
        { varbit: 354, value: Number(state.gems) },
        { varbit: 355, value: Number(state.statuetteTaken) },
        { varbit: 356, value: Number(state.seenBelow) },
    ];
};

export const update = (player: Player, changes: Partial<GolemState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const isHeadOpen = (player: Player): boolean => headOpen.has(player);

export const setHeadOpen = (player: Player, open: boolean): void => {
    headOpen[open ? 'add' : 'delete'](player);
    player.sendQuestVarps(QUEST_ID);
};

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

export const LETTER = 'rs:letter:4615';
export const NOTES = 'rs:varmen_s_notes';
export const CABINET_KEY = 'rs:display_cabinet_key';
export const STATUETTE = 'rs:statuette';
export const IMPLEMENT = 'rs:strange_implement';
export const MUSHROOM = 'rs:black_mushroom';
export const FEATHER = 'rs:phoenix_feather';
export const INK = 'rs:black_mushroom_ink';
export const PEN = 'rs:phoenix_quill_pen';
export const PROGRAM = 'rs:golem_program';
export const PAPYRUS = 'rs:papyrus';

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

export const nothingInteresting = (player: Player): void => {
    void player.sendMessage('Nothing interesting happens.');
};
