import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { ownsAny } from '@plugins/combat/core/drop-for';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { SHILO_VILLAGE_QUEST } from '@plugins/travel/shilo-village';

/**
 * Shilo Village, from both games' transcripts where they agree and Lost City 377 (quest_zombiequeen), whose odds are 289's: 377 has one rough pair
 * for them all. What rests on what, moment by moment: plans/server/review/quest-shilo-village.md.
 */
export const QUEST_ID = SHILO_VILLAGE_QUEST;

/** Varp 116, by Lost City's quest_zombiequeen.constant. */
export const Stage = {
    notStarted: 0,
    started: 1,
    foundMound: 2,
    searchedMound: 3,
    dugMound: 4,
    litMound: 5,
    ropedMound: 6,
    inAhZaRhoon: 7,
    leftAhZaRhoon: 8,
    inSonsTomb: 9,
    unlockedHill: 10,
    enteredWithBeads: 11,
    unlockedTomb: 12,
    hasRemains: 14,
} as const;
const DONE = 15;

/** Lost City's second varp, bit by bit. Our cache reads nothing from it, so it is kept here and sent to nobody. */
interface Notes {
    /** The table has no wood left. */
    usedTable?: boolean;
    /** Trufitus has read the plaque. */
    readPlaque?: boolean;
    /** The scraps of paper beside the dolmen are used up. */
    copiedDolmen?: boolean;
    /** The crystal asks no more before it draws. */
    alwaysDraws?: boolean;
    /** The lock of bone has been seen. */
    foundLock?: boolean;
    readTattered?: boolean;
    readCrumpled?: boolean;
    /** How many bones the skeletons' doors have. */
    bones?: number;
    /** Which of Nazastarool's forms are beaten. */
    beaten?: number[];
    /** How often Trufitus has been told that it is done. */
    toldTrufitus?: number;
}
export const notesOf = (player: Player): Readonly<Notes> => player.getQuest(QUEST_ID).metadata as Notes;
export const notes = (player: Player, more: Notes): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, more);
};
export const hasBeaten = (player: Player, form: number): boolean => notesOf(player).beaten?.includes(form) === true;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? DONE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === DONE;
export const isUnderWay = (player: Player): boolean => stageOf(player) > Stage.notStarted && !isDone(player);
/** On to a stage, for whoever is under way and not there yet. */
export const comesTo = (player: Player, stage: number): void => {
    if (isUnderWay(player) && stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};
/** On from one stage to the next, for whoever stands at it. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

export const shiloVarps: QuestVarps = quest => [
    { varp: 116, value: quest.complete ? DONE + ((quest.metadata as Notes).toldTrufitus ?? 0) : Number(quest.progress) },
];

export const Item = {
    belt: 'rs:wampum_belt',
    plaque: 'rs:stone_plaque',
    tattered: 'rs:tattered_scroll',
    crumpled: 'rs:crumpled_scroll',
    zadimus: 'rs:zadimus_corpse',
    shard: 'rs:bone_shard',
    key: 'rs:bone_key',
    pommel: 'rs:sword_pommel',
    crystal: 'rs:locating_crystal',
    notes: 'rs:bervirius_notes',
    boneBeads: 'rs:bone_beads',
    beads: 'rs:beads_of_the_dead',
    remains: 'rs:rashiliyia_corpse',
    falseCoins: 'rs:coins:617',
    spade: 'rs:spade',
    rope: 'rs:rope',
    chisel: 'rs:chisel',
    wire: 'rs:bronze_wire',
    bones: 'rs:bones',
    papyrus: 'rs:papyrus',
    charcoal: 'rs:charcoal',
} as const;

export const carries = (player: Player, item: string): boolean => player.inventory.has(item);
/** In the pack, worn or in the bank. */
export const hasOne = (player: Player, item: string): boolean => ownsAny(player, item);
export const wearsBeads = (player: Player): boolean => player.isItemEquipped(Item.beads);
export const gives = (player: Player, item: string): void => giveOrDrop(player, { itemId: gameId(item), amount: 1 });
/** The pommel, or what is made of it. */
export const hasPommel = (player: Player): boolean => [Item.pommel, Item.boneBeads, Item.beads].some(item => hasOne(player, item));
/** One box of the game's own voice. */
export const says = (player: Player, line: string): Promise<unknown> => dialogue([player], [text => line]);
