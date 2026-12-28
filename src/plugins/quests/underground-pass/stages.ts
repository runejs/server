import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ownsAny } from '@plugins/combat/core/drop-for';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Underground Pass, from two films of 2007 (qLOlt012bXI, ya7Cp845W_M), RuneScape's transcript and Lost City 377 (quest_upass). Old School rebuilt
 * the quest in 2019 and is not used. What rests on what, moment by moment: plans/server/review/quest-underground-pass.md.
 */
export const QUEST_ID = 'rs:underground_pass';

/** Ten to one of varp 161 (Lost City's quest_upass.constant), which knows nothing yet of whoever has only been asked by the King. */
export const Stage = {
    notStarted: 0,
    asked: 5,
    metKoftik: 10,
    overBridge: 20,
    downWell: 30,
    killedUnicorn: 40,
    inCavern: 50,
    metNiloof: 60,
    hasDoll: 70,
    facedIban: 80,
    ibanIsDead: 90,
} as const;
const DONE = 100;

export const ORBS = ['rs:orb_of_light', 'rs:orb_of_light:1482', 'rs:orb_of_light:1483', 'rs:orb_of_light:1484'] as const;
/** What the well before the great doors is fed. */
export const OFFERINGS = ['rs:unicorn_horn:1487', 'rs:paladin_s_badge', 'rs:paladin_s_badge:1489', 'rs:paladin_s_badge:1490'] as const;
export const ELEMENTS = ['blood', 'dove', 'ashes', 'shadow'] as const;
type Element = (typeof ELEMENTS)[number];

/** Varp 162 in Lost City, bit by bit. Our cache reads nothing from it, so it is kept here and sent to nobody. */
interface Notes {
    /** Which pair of rows bears in each of the grid's three columns, from the east. */
    grid?: number[];
    burnt?: string[];
    searchedCrate?: boolean;
    metJerro?: boolean;
    offered?: string[];
    metMadKoftik?: boolean;
    readJournal?: boolean;
    readHistory?: boolean;
    readWell?: boolean;
    catIsHome?: boolean;
    onDoll?: Element[];
    tombIsWet?: boolean;
}
export const notesOf = (player: Player): Readonly<Notes> => player.getQuest(QUEST_ID).metadata as Notes;
export const notes = (player: Player, more: Notes): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, more);
};
const withOne = <T>(list: T[] | undefined, one: T): T[] => [...new Set([...(list ?? []), one])];
export const burns = (player: Player, orb: string): void => notes(player, { burnt: withOne(notesOf(player).burnt, orb) });
export const hasBurntAll = (player: Player): boolean => ORBS.every(orb => notesOf(player).burnt?.includes(orb));
export const offers = (player: Player, thing: string): void => notes(player, { offered: withOne(notesOf(player).offered, thing) });
export const hasOfferedAll = (player: Player): boolean => OFFERINGS.every(thing => notesOf(player).offered?.includes(thing));
export const putsOnDoll = (player: Player, element: Element): void => notes(player, { onDoll: withOne(notesOf(player).onDoll, element) });
export const isOnDoll = (player: Player, element: Element): boolean => notesOf(player).onDoll?.includes(element) === true;
export const dollIsWhole = (player: Player): boolean => ELEMENTS.every(element => isOnDoll(player, element));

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

export const undergroundPassVarps: QuestVarps = quest => [
    { varp: 161, value: quest.complete ? 10 : Math.floor(Number(quest.progress) / 10) },
];

export const Item = {
    cloth: 'rs:damp_cloth',
    rope: 'rs:rope',
    plank: 'rs:plank',
    spade: 'rs:spade',
    railing: 'rs:piece_of_railing',
    horn: 'rs:unicorn_horn:1487',
    cat: 'rs:witch_s_cat',
    doll: 'rs:doll_of_iban',
    journal: 'rs:old_journal',
    history: 'rs:history_of_iban',
    gauntlets: 'rs:klank_s_gauntlets',
    dove: 'rs:iban_s_dove',
    shadow: 'rs:iban_s_shadow',
    brew: 'rs:dwarf_brew',
    ashes: 'rs:iban_s_ashes',
    bucket: 'rs:bucket',
    tinderbox: 'rs:tinderbox',
    staff: 'rs:ibans_staff',
    brokenStaff: 'rs:iban_s_staff',
    robeTop: 'rs:zamorak_robe:1035',
    robeSkirt: 'rs:zamorak_robe',
} as const;

export const carries = (player: Player, item: string): boolean => player.inventory.has(item);
export const hasOne = (player: Player, item: string): boolean => ownsAny(player, item);
export const gives = (player: Player, item: string, amount = 1): void => giveOrDrop(player, { itemId: gameId(item), amount });

/** Something of the map's, for what a script does to it: nothing where it stands otherwise at the moment. */
export const mapObject = (player: Player, objectId: number, x: number, y: number, level = 0): LandscapeObject | null =>
    activeWorld.findObjectAtLocation(player, objectId, new Position(x, y, level)).object;
export const animatesObject = (player: Player, animation: number, objectId: number, x: number, y: number, level = 0): void => {
    const object = mapObject(player, objectId, x, y, level);
    if (object) {
        player.instance.animateGameObject(object, animation);
    }
};
/** A share of the hitpoints one has now, as every fall in the pass costs. */
export const shareOf = (player: Player, percent: number): number => Math.floor((player.skills.getLevel('hitpoints') * percent) / 100);
