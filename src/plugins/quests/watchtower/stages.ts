import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Watch Tower, from Lost City 377 (quest_itwatchtower). Jagex remade it on 5 December 2006, five weeks after our cache, whose movements and sounds end before the
 * remake's begin: today's transcripts of both games are of the other quest. What rests on which, and what has no source: plans/server/review/quest-watchtower.md.
 *
 * UNVERIFIED (MT-92): the words. 160 of Lost City's lines stand in neither transcript, as the remake has others there. A film of the quest before December 2006
 * would settle them.
 */
export const QUEST_ID = 'rs:watch_tower';
const Varp = { stage: 212, bits: 213, gold: 214 } as const;

/** %itwatchtower, by its names in quest_itwatchtower.constant. */
export const Stage = {
    notStarted: 0,
    started: 1,
    showedNails: 2,
    /** The wizard has put the ogres' three parts together. */
    hasRelic: 3,
    gaveRelic: 4,
    heardRiddle: 5,
    solvedRiddle: 6,
    /** The mad skavid's crystal. */
    hasSkavidCrystal: 7,
    fedNightshade: 8,
    knowsPotion: 9,
    hasPotion: 10,
    showedCrystals: 11,
} as const;
const COMPLETE = 13;
/** Done, and the wizard's scroll read. */
const KNOWS_SPELL = 14;

/** %itwatchtower_bits: what is done in no order of its own, each where Lost City has it. */
export const Bit = {
    toldOfRelic: 0,
    metToban: 1,
    helpedToban: 2,
    metOg: 5,
    helpedOg: 6,
    partOfOg: 7,
    partOfGrew: 8,
    partOfToban: 9,
    knowsWords: 12,
    ar: 13,
    ig: 14,
    cur: 15,
    nod: 16,
} as const;
export type BitName = keyof typeof Bit;
/** Counted in two or three bits of the same number. */
const Counted = {
    /** 1: he wants Gorad's tooth; 2: he has it. */
    grew: { from: 3, bits: 2 },
    /** 1: the guards of the low wall want something from the market; 2: they have had it. */
    wall: { from: 10, bits: 2 },
    shamans: { from: 17, bits: 3 },
} as const;
type CountName = keyof typeof Counted;
export const Asked = { nothing: 0, waits: 1, given: 2 } as const;
export const ALL_SHAMANS = 6;

export interface WatchState {
    bits?: number;
    /** What the guards of the south-east gate want of anybody, quest or none: see Asked. */
    gold?: number;
    hasReadScroll?: boolean;
}
export const stateOf = (player: Player): WatchState => player.getQuest(QUEST_ID).metadata;
export const update = (player: Player, changes: WatchState): void => {
    Object.assign(stateOf(player), changes);
    player.sendQuestVarps(QUEST_ID);
};

const bitsOf = (player: Player): number => stateOf(player).bits ?? 0;
export const has = (player: Player, ...names: BitName[]): boolean => names.every(name => (bitsOf(player) >> Bit[name]) & 1);
export const note = (player: Player, name: BitName): void => update(player, { bits: bitsOf(player) | (1 << Bit[name]) });
export const countOf = (player: Player, name: CountName): number =>
    (bitsOf(player) >> Counted[name].from) & ((1 << Counted[name].bits) - 1);
export const count = (player: Player, name: CountName, value: number): void => {
    const { from, bits } = Counted[name];
    update(player, { bits: (bitsOf(player) & ~(((1 << bits) - 1) << from)) | (value << from) });
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
/** The spell is the scroll's, not the quest's. */
export const knowsWatchtowerTeleport = (player: Player): boolean => isDone(player) && !!stateOf(player).hasReadScroll;

/** Onward to a stage, and never back: what is done late or twice changes nothing. */
export const reaches = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const watchVarps: QuestVarps = ({ complete, progress, metadata }) => {
    const { bits = 0, gold = 0, hasReadScroll } = metadata as WatchState;
    return [
        { varp: Varp.stage, value: complete ? (hasReadScroll ? KNOWS_SPELL : COMPLETE) : Number(progress) },
        { varp: Varp.bits, value: bits },
        { varp: Varp.gold, value: gold },
    ];
};
