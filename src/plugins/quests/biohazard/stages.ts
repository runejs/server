import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ownsAny } from '@plugins/combat/core/drop-for';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * Biohazard, from RuneScape's transcript and Lost City 377 (quest_biohazard), which agree; Old School wrote its talk anew in 2019-20 and is
 * not used. What rests on what, moment by moment: plans/server/review/quest-plague-city-and-biohazard.md.
 */
export const QUEST_ID = 'rs:biohazard';

/** Varp 68, by Lost City's quest_biohazard.constant. */
export const Stage = {
    notStarted: 0,
    started: 1,
    knowsOfOmart: 2,
    threwFeed: 3,
    freedPigeons: 4,
    overTheWall: 5,
    spoiltStew: 6,
    hasDistillator: 7,
    gaveDistillator: 10,
    hasTouchPaper: 12,
    knowsTheTruth: 14,
    toldElena: 15,
} as const;
const DONE = 16;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? DONE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === DONE;
export const isBetween = (player: Player, first: number, last: number): boolean => stageOf(player) >= first && stageOf(player) <= last;

/** On from one stage to the next, for whoever stands at it; whether they did. */
export const goesFrom = (player: Player, from: number, to: number): boolean => {
    if (stageOf(player) !== from) {
        return false;
    }
    player.setQuestProgress(QUEST_ID, to);
    return true;
};

export const biohazardVarps: QuestVarps = quest => [{ varp: 68, value: quest.complete ? DONE : Number(quest.progress) }];

export const Item = {
    feed: 'rs:bird_feed',
    pigeons: 'rs:pigeon_cage',
    emptyCage: 'rs:pigeon_cage:425',
    apple: 'rs:rotten_apple',
    gown: 'rs:doctors_gown',
    key: 'rs:key:423',
    distillator: 'rs:distillator',
    ethenea: 'rs:ethenea',
    honey: 'rs:liquid_honey',
    broline: 'rs:sulphuric_broline',
    sample: 'rs:plague_sample',
    paper: 'rs:touch_paper',
    priestTop: 'rs:priest_gown',
    priestSkirt: 'rs:priest_gown:428',
} as const;
export const VIALS = [Item.ethenea, Item.honey, Item.broline] as const;
export type Vial = (typeof VIALS)[number];

export const hasOne = (player: Player, item: string): boolean => ownsAny(player, item);
export const carries = (player: Player, item: string): boolean => player.inventory.has(item);
export const gives = (player: Player, item: string): void => giveOrDrop(player, { itemId: gameId(item), amount: 1 });
export const wearsGown = (player: Player): boolean => player.isItemEquipped(Item.gown);
export const isDressedAsPriest = (player: Player): boolean =>
    player.isItemEquipped(Item.priestTop) && player.isItemEquipped(Item.priestSkirt);

/** As she is seen at home, once she is free. */
export const ELENA = 'rs:elena';
export const JERICO = 'rs:jerico';
export const OMART = 'rs:omart';
export const KILRON = 'rs:kilron';
export const SICK_MOURNER = 'rs:mourner:370';
export const WATCHTOWER_MOURNER = 'rs:mourner:372';
