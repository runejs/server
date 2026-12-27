import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The Grand Tree, from Lost City 377 (quest_grandtree, whole, with area_gnome's Hazelmere, gate and gliders). What must be so, line by line:
 * plans/server/review/grandtree-should-be-so.md.
 *
 * UNVERIFIED (CQ-119): cameras, ticks, chances and the journal, and those words that no film shows. The text of the film iIf98JWB9JI (13 May
 * 2007) has Glough's trap, the roots and the end. A film of the rest, LFvLBRCxFwk (2013) first, would settle most of it.
 *
 * Stages are Lost City's %grandtree, varp 150. Its varps 151 and 152, which root the rock is under and what Femi was answered, are read by
 * nothing in the client, and are in the quest's metadata.
 */
export const QUEST_ID = 'rs:the_grand_tree';

export const Stage = {
    notStarted: 0,
    started: 10,
    heardHazelmere: 20,
    toldKing: 30,
    toldGlough: 40,
    maySeePrisoner: 50,
    heardPrisoner: 60,
    foundJournal: 70,
    outOfPrison: 80,
    hasOrder: 90,
    heardOfKey: 100,
    foundPlans: 110,
    gotTwigs: 120,
    openedTrapdoor: 130,
    beatDemon: 140,
    searchesRoots: 150,
} as const;
export const COMPLETE = 160;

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

export const treeVarps: QuestVarps = quest => [{ varp: 150, value: quest.complete ? COMPLETE : Number(quest.progress) }];

/** What Femi was answered when she asked for help with her boxes; nothing before she has asked. */
export type FemiWas = 'helped' | 'refused';
export const femiWas = (player: Player): FemiWas | undefined => player.getQuest(QUEST_ID).metadata.femi as FemiWas | undefined;
export const answersFemi = (player: Player, answer: FemiWas): void => {
    player.getQuest(QUEST_ID).metadata.femi = answer;
};

export const BARK = 'rs:bark_sample';
export const TRANSLATIONS = 'rs:translation_book';
export const GLOUGHS_JOURNAL = 'rs:glough_s_journal';
export const HAZELMERES_SCROLL = 'rs:hazelmere_s_scroll';
export const ORDER = 'rs:lumber_order';
export const GLOUGHS_KEY = 'rs:glough_s_key';
/** T, U, Z and O. */
export const TWIGS = ['rs:twigs', 'rs:twigs:790', 'rs:twigs:791', 'rs:twigs:792'] as const;
export const ROCK = 'rs:daconia_rock';
export const PLANS = 'rs:invasion_plans';

export const KING = 'rs:king_narnode_shareen';
export const GLOUGH = 'rs:glough';
export const HAZELMERE = 'rs:hazelmere';
export const CHARLIE = 'rs:charlie';
export const ANITA = 'rs:anita';
export const FEMI = 'rs:femi';
export const FOREMAN = 'rs:foreman';
export const GUARD = 'rs:gnome_guard';
export const ERRDO = 'rs:captain_errdo';
export const DEMON = 'rs:black_demon:677';

/** ~obj_gettotal: on them, worn or in the bank. */
export const owns = (player: Player, key: string): boolean =>
    player.inventory.has(key) || player.bank.has(key) || player.isItemEquipped(key);

/** Out of the pack and the bank. */
export const takesAll = (player: Player, ...keys: string[]): void => {
    for (const from of [player.inventory, player.bank]) {
        keys.flatMap(key => from.findAll(gameId(key))).forEach(slot => from.remove(slot));
    }
};

/** How the script has things drawn in its boxes: at 250, and the thicker of them half way down. */
export const FLAT = { scale: 250 } as const;
export const THICK = { scale: 250, y: 16 } as const;
