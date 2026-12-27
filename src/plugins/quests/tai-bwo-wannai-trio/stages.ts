import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Tai Bwo Wannai Trio. Lost City 289's quest_tbwt is the ground of it, corrected by a recording of the whole quest (OSRS 75, ticks 3068 to
 * 5054) and by one of its beginning (1102). What must be so, line by line: plans/server/review/trio-should-be-so.md.
 *
 * Stages are Jagex's varp 320, which is 6 once the quest is done, and which moves the three sons from the jungle to their houses. How far each
 * of them is, and Lubufu, is told to nobody: neither the recording nor our cache has it.
 */
export const QUEST_ID = 'rs:tai_bwo_wannai_trio';
const VARP = 320;
const COMPLETE = 6;

export const Stage = {
    notStarted: 0,
    spokeToTimfraku: 1,
    askedForHelp: 2,
    started: 3,
    /** All three sons will come home. */
    sonsReturn: 4,
    paid: 5,
} as const;

export const Tiadeche = {
    unknown: 0,
    met: 1,
    wantsKarambwan: 2,
    caughtKarambwan: 3,
    wantsManual: 4,
    manualWritten: 5,
    done: 6,
    rewarded: 7,
} as const;
export const Tinsay = {
    unknown: 0,
    met: 1,
    wantsRum: 2,
    hadRum: 3,
    wantsSandwich: 4,
    hadSandwich: 5,
    wantsBones: 6,
    done: 7,
    rewarded: 8,
} as const;
export const Tamayu = { unknown: 0, met: 1, hunts: 2, wasWatched: 3, done: 4, rewarded: 5 } as const;
export const Lubufu = {
    unknown: 0,
    met: 1,
    talkedTo: 2,
    saidWhatHeDoes: 3,
    offeredHelp: 4,
    wantsBait: 5,
    hasBait: 6,
    offers: 7,
    accepted: 8,
    /** The apprentice, vessel in hand. */
    done: 9,
} as const;

/** What the player called themselves at Timfraku's. */
export type Title = 'adventurer' | 'explorer' | 'wayfarer' | 'nobody';

/** The spear Tamayu has been given, for what it is worth on the hunt. */
export interface Spear {
    isGoodEnough: boolean;
    /** With weapon poison, or with karambwan paste, which counts as poison too. */
    poison: 'none' | 'weapon' | 'karambwan';
}

export interface TrioState {
    title: Title;
    tiadeche: number;
    tinsay: number;
    tamayu: number;
    lubufu: number;
    /** Karambwanji Lubufu has had of the twenty, and questions he has answered since. */
    bait: number;
    questions: number;
    hasFirstCatch: boolean;
    agilityDoses: number;
    spear: Spear;
}

const AT_FIRST: TrioState = {
    title: 'adventurer',
    tiadeche: Tiadeche.unknown,
    tinsay: Tinsay.unknown,
    tamayu: Tamayu.unknown,
    lubufu: Lubufu.unknown,
    bait: 0,
    questions: 0,
    hasFirstCatch: false,
    agilityDoses: 0,
    spear: { isGoodEnough: false, poison: 'none' },
};

export const stateOf = (player: Player): TrioState => ({ ...AT_FIRST, ...player.getQuest(QUEST_ID).metadata });

export const update = (player: Player, changes: Partial<TrioState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

export const trioVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

/** From the word given to Timfraku until he has paid. */
export const isUnderWay = (player: Player): boolean => stageOf(player) >= Stage.started && !isDone(player);

/** On to a stage, for whoever is not so far yet. */
export const reach = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

/** Whether Lubufu has taught them how to fish for karambwan. */
export const isApprentice = (player: Player): boolean => stateOf(player).lubufu === Lubufu.done;

/** Asked as each son says that he will come: with the last of them, and Lubufu's secret learnt, there is only their father left to see. */
export const sonWillReturn = (player: Player): void => {
    const { tiadeche, tinsay, tamayu, lubufu } = stateOf(player);
    if (
        stageOf(player) === Stage.started &&
        tiadeche === Tiadeche.done &&
        tinsay === Tinsay.done &&
        tamayu === Tamayu.done &&
        lubufu === Lubufu.done
    ) {
        player.setQuestProgress(QUEST_ID, Stage.sonsReturn);
    }
};

export const VESSEL = 'rs:karambwan_vessel';
export const BAITED_VESSEL = 'rs:karambwan_vessel:3159';
export const RAW_KARAMBWAN = 'rs:raw_karambwan';
export const RAW_KARAMBWANJI = 'rs:raw_karambwanji';
export const MANUAL = 'rs:crafting_manual';
export const SEAWEED = 'rs:seaweed';
export const MONKEY_CORPSE = 'rs:monkey_corpse';
export const STUFFED_MONKEY = 'rs:stuffed_monkey';
export const MONKEY_SKIN = 'rs:monkey_skin';
export const MONKEY_BONES = 'rs:bones_monkey_normal';
export const SANDWICH = 'rs:seaweed_sandwich';
/** Karamjan rum with slices of banana in it, and with a whole one in its neck. */
export const SLICED_BANANA_RUM = 'rs:karamjan_rum:3164';
export const BANANA_RUM = 'rs:karamjan_rum:3165';
export const RUNE_SPEAR_KP = 'rs:rune_spear_kp';

/** Jogre bones in all the states one can bring them to. */
export const Bones = {
    raw: 'rs:bones_jogre',
    burnt: 'rs:burnt_jogre_bones',
    burntInRawPaste: 'rs:pasty_jogre_bones',
    burntInCookedPaste: 'rs:pasty_jogre_bones:3129',
    burntMarinated: 'rs:marinated_j_bones',
    inRawPaste: 'rs:pasty_jogre_bones:3131',
    inCookedPaste: 'rs:pasty_jogre_bones:3132',
    marinated: 'rs:marinated_j_bones:3133',
} as const;
