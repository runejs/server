import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Shades of Mort'ton, from Lost City 289 (quest_mortton and game_mortton, of 2004) and one whole recording (OSRS 1846, ticks 7134 to 10440),
 * put right by films and guides of 2006 and 2007. What must be so, line by line: plans/server/review/shades-should-be-so.md.
 *
 * Stages are Lost City's %morttonquest, varp 339, by which the recording goes as well.
 */
export const QUEST_ID = 'rs:shades_of_mortton';

export const Stage = {
    notStarted: 0,
    readDiary: 5,
    madeSerum: 10,
    /** Razmire wants five shades dead; each of them is five more. */
    killsShades: 15,
    killedFive: 40,
    remainsToRazmire: 45,
    remainsToUlsquire: 47,
    /** Ulsquire has told of the temple. */
    knowsOfTemple: 50,
    rebuildsTemple: 55,
    mayLightAltar: 60,
    hasSacredOil: 65,
    hasPyreLogs: 70,
    logsOnPyre: 75,
    litPyre: 80,
} as const;

const COMPLETE = 85;
/** What one shade more is worth on the way from {@link Stage.killsShades} to {@link Stage.killedFive}. */
export const ONE_SHADE = 5;

export type Man = 'razmire' | 'ulsquire';

/** What is kept of a player. */
export interface MorttonState {
    /** Whom they have used serum on, ever; and on whom the serum for good. */
    curedOnce: Partial<Record<Man, boolean>>;
    curedForGood: Partial<Record<Man, boolean>>;
    hasMadePermanentSerum: boolean;
    hasSearchedTable: boolean;
    /** What is left to build with, 800 to a brick, a beam and five paste. */
    resources: number;
    hasOil: boolean;
    knowsLair: boolean;
    hasSoldDiary: boolean;
}

const AT_FIRST: MorttonState = {
    curedOnce: {},
    curedForGood: {},
    hasMadePermanentSerum: false,
    hasSearchedTable: false,
    resources: 0,
    hasOil: false,
    knowsLair: false,
    hasSoldDiary: false,
};

/** What a player has only for as long as they are on. */
export interface MorttonVisit {
    /** The world's tick from which each of the two is no longer himself to the player. */
    curedUntil: Partial<Record<Man, number>>;
    /** Thirty to the per cent. */
    sanctity: number;
    /** The pyre with their logs on it, by its place among {@link PYRES}, from 1. */
    pyre: number;
    hasHeardPoolIsFull: boolean;
}

const visits = new WeakMap<Player, MorttonVisit>();
export const visitOf = (player: Player): MorttonVisit => {
    const visit = visits.get(player) ?? { curedUntil: {}, sanctity: 0, pyre: 0, hasHeardPoolIsFull: false };
    visits.set(player, visit);
    return visit;
};

export const stateOf = (player: Player): MorttonState => ({ ...AT_FIRST, ...player.getQuest(QUEST_ID).metadata });

export const showState = (player: Player): void => player.sendQuestVarps(QUEST_ID);

export const update = (player: Player, changes: Partial<MorttonState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    showState(player);
};

export const updateVisit = (player: Player, changes: Partial<MorttonVisit>): void => {
    Object.assign(visitOf(player), changes);
    showState(player);
};

export const RESOURCES_PER_CENT = 150;
export const SANCTITY_PER_CENT = 30;
const PYRE_BIT = 9;
const RESOURCES_BIT = 14;

/** The temple's strength is everybody's, and shown to who is there (temple/overlay.ts). */
export const mortonVarps: QuestVarps = (quest, player) => {
    const state: MorttonState = { ...AT_FIRST, ...quest.metadata };
    const { curedUntil, pyre, hasHeardPoolIsFull } = visitOf(player);
    const bits: Record<number, boolean | undefined> = {
        0: state.curedOnce.ulsquire,
        1: curedUntil.ulsquire !== undefined,
        2: state.curedOnce.razmire,
        3: curedUntil.razmire !== undefined,
        5: state.curedForGood.ulsquire,
        6: state.curedForGood.razmire,
        7: state.hasMadePermanentSerum,
        8: state.hasSearchedTable,
        28: state.hasOil,
        29: state.knowsLair,
        30: state.hasSoldDiary,
        31: hasHeardPoolIsFull,
    };
    const flags = Object.entries(bits).reduce((all, [bit, isSet]) => (isSet ? all | (1 << Number(bit)) : all), 0);
    return [
        { varp: 339, value: quest.complete ? COMPLETE : Number(quest.progress) },
        { varp: 340, value: flags | (pyre << PYRE_BIT) | (state.resources << RESOURCES_BIT) },
    ];
};

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);
/** On to a stage, for whoever is not so far yet. */
export const reach = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        setStage(player, stage);
    }
};

export const DIARY = 'rs:diary:3395';
export const LOAR_REMAINS = 'rs:loar_remains';
export const TINDERBOX = 'rs:tinderbox';

/** Everything that comes in doses here, from four down to one. */
const doses = (name: string): string[] => [4, 3, 2, 1].map(left => `rs:${name}_${left}`);
export const SERUM = doses('serum_207');
export const PERMANENT_SERUM = doses('serum_208');
export const OLIVE_OIL = doses('olive_oil');
export const SACRED_OIL = doses('sacred_oil');
