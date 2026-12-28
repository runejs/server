import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ownsAny } from '@plugins/combat/core/drop-for';

/**
 * Plague City as Jagex reworked it on 20 February 2006. The words are RuneScape's transcript's; Lost City 377 has the quest from before that,
 * and gives the stages and whatever the transcript is silent on; Old School wrote its talk anew in 2019-20 and is not used. What rests on
 * what, moment by moment: plans/server/review/quest-plague-city-and-biohazard.md.
 */
export const QUEST_ID = 'rs:plague_city';

/** Varp 165, by Lost City's quest_elena.constant. */
export const Stage = {
    notStarted: 0,
    started: 1,
    hasMask: 2,
    /** Edmond has told of the digging; the next four are a bucket each. */
    softensSoil: 3,
    soilIsSoft: 7,
    dugThrough: 8,
    tiedRope: 9,
    openedPipe: 10,
    showedPicture: 20,
    returnedBook: 21,
    spokeToParents: 22,
    spokeToMilli: 23,
    wasTurnedAway: 24,
    spokeToClerk: 25,
    hasNote: 26,
    curedBravek: 27,
    freedElena: 28,
} as const;
const DONE = 29;
const SCROLL_READ = 30;

interface Notes {
    triedGrill?: boolean;
    /** The scroll Edmond gives has been read, and with it the spell is known. */
    readScroll?: boolean;
    /** Done, and still down there with Edmond. */
    edmondIsBelow?: boolean;
    /** The mourners have found the tunnel and filled it in: Biohazard's beginning. */
    tunnelIsFilled?: boolean;
}
export const notesOf = (player: Player): Readonly<Notes> => player.getQuest(QUEST_ID).metadata as Notes;
export const notes = (player: Player, more: Notes): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, more);
    player.sendQuestVarps(QUEST_ID);
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? DONE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === DONE;
export const isBetween = (player: Player, first: number, last: number): boolean => stageOf(player) >= first && stageOf(player) <= last;

/** On from an earlier stage to a later one, for whoever has begun it; never back. */
export const comesTo = (player: Player, stage: number): void => {
    if (stageOf(player) !== Stage.notStarted && stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};
export const begins = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted) {
        player.setQuestProgress(QUEST_ID, Stage.started);
    }
};

/** Who sees the pipe open, though it is not yet: while they pull at it. */
const pulling = new WeakSet<Player>();
export const seesPipeOpen = (player: Player, does: boolean): void => {
    if (does) {
        pulling.add(player);
    } else {
        pulling.delete(player);
    }
    player.sendQuestVarps(QUEST_ID);
};

/**
 * What the player alone sees changed, by varp 667 and Jagex's names for its bits: Edmond above or below, Elena in her cell or at home, the
 * hole in the garden, the grill tried, and the pipe: whole, with the rope on it, or open.
 */
export const plagueCityVarps: QuestVarps = (quest, player) => {
    const { triedGrill, readScroll, edmondIsBelow, tunnelIsFilled } = notesOf(player);
    const stage = quest.complete ? DONE : Number(quest.progress);
    const isBelow = quest.complete ? edmondIsBelow : stage >= Stage.dugThrough;
    return [
        { varp: 165, value: quest.complete && readScroll ? SCROLL_READ : stage },
        { varbit: 1783, value: isBelow ? 1 : 0 },
        { varbit: 1784, value: stage >= Stage.freedElena ? 1 : 0 },
        { varbit: 1785, value: stage >= Stage.dugThrough && !tunnelIsFilled ? 1 : 0 },
        { varbit: 1786, value: triedGrill ? 1 : 0 },
        { varbit: 1787, value: stage >= Stage.openedPipe || pulling.has(player) ? 2 : stage === Stage.tiedRope ? 1 : 0 },
    ];
};

export const Item = {
    dwellberries: 'rs:dwellberries',
    mask: 'rs:gas_mask',
    spade: 'rs:spade',
    rope: 'rs:rope',
    picture: 'rs:picture',
    book: 'rs:book:1509',
    note: 'rs:a_scruffy_note',
    cure: 'rs:hangover_cure',
    warrant: 'rs:warrant',
    key: 'rs:a_small_key',
    scroll: 'rs:a_magic_scroll',
} as const;

export const hasOne = (player: Player, item: string): boolean => ownsAny(player, item);
export const wearsMask = (player: Player): boolean => player.isItemEquipped(Item.mask);

/** Two of each stand in the world, and which of them a player sees goes by varp 667: Edmond's above and below, Elena's in the cell and at home. */
export const EDMONDS = ['rs:unnamed_3213', 'rs:unnamed_3214'];
export const PRISONER = 'rs:unnamed_715';
/** As whom they are seen, and clicked. */
export const EDMOND = 'rs:edmond';
export const ELENA_IN_CELL = 'rs:elena:3215';
export const BRAVEK = 'rs:bravek';
export const TED = 'rs:ted_rehnison';
