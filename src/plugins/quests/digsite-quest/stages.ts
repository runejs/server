import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Digsite Quest as Jagex reworked it on 22 August 2006, ten weeks before our cache. The ways of it are Lost City 377's quest_itexam, which is of the quest
 * before that; the words Old School's, the ticks and finds four recordings' (70, 90, 1703 and 3231). What must be so, line by line, and from where:
 * plans/server/review/quest-digsite-quest.md, and research's page beside it.
 *
 * UNVERIFIED (MF-200): that Old School's words are those of 2006, but for the lines Lost City has too, and all faces but the few recorded. A film of the
 * quest from between 22 August 2006 and the summer of 2007 would settle it.
 */
export const QUEST_ID = 'rs:digsite_quest';

/** Varp 131, itexamlevel. */
const VARP = 131;
export const Stage = {
    notStarted: 0,
    needsStamp: 1,
    firstExam: 2,
    secondExam: 3,
    thirdExam: 4,
    needsFind: 5,
    mayGoDown: 6,
    compoundPoured: 7,
    wayIsOpen: 8,
} as const;
const COMPLETE = 9;

export type Colour = 'green' | 'orange' | 'purple';
export type Winch = 'south' | 'north';

/** What the quest saves besides its stage. */
export interface DigsiteState {
    /** The students who have asked a favour, and those who have told their answer, for the exam that is ahead. */
    asked: Colour[];
    told: Colour[];
    hadTea: boolean;
    /** The winches with a rope of theirs on. */
    ropes: Winch[];
    barrelIsOpen: boolean;
    letterWasStamped: boolean;
    talismanWasSeen: boolean;
}
const UNTOUCHED: DigsiteState = {
    asked: [],
    told: [],
    hadTea: false,
    ropes: [],
    barrelIsOpen: false,
    letterWasStamped: false,
    talismanWasSeen: false,
};

export const stateOf = (player: Player): DigsiteState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<DigsiteState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

export const LETTER = 'rs:unstamped_letter';
export const STAMPED_LETTER = 'rs:sealed_letter';
export const INVITATION = 'rs:invitation_letter';
export const TROWEL = 'rs:trowel';
export const ROCK_PICK = 'rs:rock_pick';
export const JAR = 'rs:specimen_jar';
export const BRUSH = 'rs:specimen_brush';
export const CRACKED_SAMPLE = 'rs:cracked_sample';
export const SKULL = 'rs:animal_skull';
export const CUP = 'rs:special_cup';
export const TEDDY = 'rs:teddy';
export const TALISMAN = 'rs:ancient_talisman';
export const TABLET = 'rs:stone_tablet';
export const NUGGETS = 'rs:nuggets';
export const EMPTY_TRAY = 'rs:panning_tray';
export const GOLD_TRAY = 'rs:panning_tray:678';
export const MUD_TRAY = 'rs:panning_tray:679';
export const TINDERBOX = 'rs:tinderbox';
export const ROPE = 'rs:rope';
export const CHEST_KEY = 'rs:chest_key:709';

export const carries = (player: Player, key: string): boolean => player.inventory.has(key);
export const owns = (player: Player, key: string): boolean => carries(player, key) || player.bank.has(key);

/** Whose each of the three lost things is. */
export const LOST: Record<Colour, string> = { green: SKULL, orange: CUP, purple: TEDDY };
/** Whether a student still misses it, and the player has none with them: so one lost again is found again. */
export const isMissed = (player: Player, colour: Colour): boolean =>
    stageOf(player) === Stage.firstExam && !stateOf(player).told.includes(colour) && !carries(player, LOST[colour]);
/** One at a time, until the expert has seen it. */
const turnsUpTalisman = (player: Player): boolean => !stateOf(player).talismanWasSeen && !carries(player, TALISMAN);

const TURNS_UP: Record<string, (player: Player) => boolean> = {
    [SKULL]: player => isMissed(player, 'green'),
    [CUP]: player => isMissed(player, 'orange'),
    [TALISMAN]: turnsUpTalisman,
};
/** Whether this comes to light for the player, where a table of finds has it: everything does but what belongs to a stage of the quest. */
export const turnsUp = (player: Player, item: string | undefined): boolean => (item ? TURNS_UP[item]?.(player) : undefined) ?? true;

/**
 * The tablet on the cavern's floor, varbit 2548. In Lost City it is taken once and never again, and whoever loses it before the expert has it can never
 * finish; here it lies there again for them. UNVERIFIED (MF-200): that is ours, so that nobody is stuck. How it was, a film or a player's word would settle.
 */
export const tabletIsGone = (player: Player): boolean => isDone(player) || owns(player, TABLET);

const BARREL = 2547;
const TABLET_GONE = 2548;
export const digsiteVarps: QuestVarps = (quest, player) => [
    { varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) },
    { varbit: BARREL, value: quest.metadata.barrelIsOpen ? 1 : 0 },
    { varbit: TABLET_GONE, value: quest.complete || owns(player, TABLET) ? 1 : 0 },
];
