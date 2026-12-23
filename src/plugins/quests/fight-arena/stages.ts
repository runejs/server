import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Emote } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';

/**
 * Fight Arena, which was not reworked before 2007 (OSRS rewrote its dialogue only in January 2023): Lost City 377's
 * quest_arena scripts and configs for the logic, the stages, the places, the moods, the items and locs; the OSRS
 * wiki's transcript of 13 December 2022, the last before the rework, for the words where they differ, with OSRS's
 * "Sammy" (a 2018 rename) put back to Jeremy as the 435 cache names him. Lost City's scripts are 2004 carry-overs;
 * its arena_journal.rs2 is a port of 2009 quest-journal screenshots.
 *
 * Stages are 377's `arenaquest` varp (quest_arena.constant). Its ^arena_complete, 14, is the quest's `complete`
 * here; 15, complete having killed General Khazard, is `complete` with `defeatedGeneral` in the quest's metadata.
 */
export const QUEST_ID = 'rs:fight_arena';

export const Stage = {
    notStarted: 0,
    /** Lady Servil asked for help. */
    started: 1,
    /** The Khazard armour from the chest. */
    obtainedArmour: 2,
    /** The guard by the stairs wants a decent drink: Khali brew. */
    spokenDrunkGuard: 3,
    /** The guard drank the brew and gave the cell keys. */
    givenKhaliBrew: 5,
    /** Jeremy set free and gone to the arena, where the ogre goes for his father. */
    enteredOgreFight: 6,
    defeatedOgre: 8,
    /** General Khazard had the player locked up, to fight for him. */
    sentToJail: 9,
    defeatedScorpion: 10,
    defeatedBouncer: 11,
    /** The Servils let go; the General came at the player himself. */
    freedServils: 12,
    defeatedGeneral: 13,
    /** 377's ^arena_complete (general/configs/quest.constant): the quest's `complete`. */
    complete: 14,
    /** Complete having killed the General: the quest's `complete` with `defeatedGeneral` in its metadata. */
    completeDefeatedGeneral: 15,
} as const;

/** The quest points (377's ^arena_questpoints) and the rewards (its queue arena_quest_complete). */
export const QUEST_POINTS = 2;
export const REWARD_ATTACK_XP = 12175;
export const REWARD_THIEVING_XP = 2175;
export const REWARD_COINS = 1000;

/** 377's arena_guard1: the guard at the prison's outer doors and the arena's cells. */
export const GUARD = 'rs:khazard_guard';
/** 377's arena_guard2: the guard by the prison's stairs who wants a drink. */
export const DRUNK_GUARD = 'rs:khazard_guard:254';
/** 377's arena_guard3: the guard in the house with the armour chest. */
export const HOUSE_GUARD = 'rs:khazard_guard:255';
/** 377's arena_guard4: the guards about the town and the arena's door. */
export const TOWN_GUARD = 'rs:khazard_guard:256';
/** 377's arena_leadguard: the guard who takes the player to the cells and out to fight. */
export const LEAD_GUARD = 'rs:khazard_guard:257';
export const GENERAL_KHAZARD = 'rs:general_khazard';
export const BARMAN = 'rs:khazard_barman';
export const KELVIN = 'rs:kelvin';
export const JOE = 'rs:joe';
export const FIGHTSLAVE = 'rs:fightslave';
export const HENGRAD = 'rs:hengrad';
export const LADY_SERVIL = 'rs:lady_servil';
/** Jeremy in his cell (377's jeremy_servil). */
export const JEREMY = 'rs:jeremy_servil';
/** Jeremy in the arena (377's jeremy_servil_arena). */
export const JEREMY_IN_ARENA = 'rs:jeremy_servil:266';
export const JUSTIN = 'rs:justin_servil';
/** 377's arena_spectator. */
export const LOCAL = 'rs:local';
export const OGRE = 'rs:khazard_ogre';
export const SCORPION = 'rs:khazard_scorpion';
export const BOUNCER = 'rs:bouncer';

/** 377's khazard_helmet and khazard_platemail. */
export const KHAZARD_HELMET = 'rs:khazard_helmet';
export const KHAZARD_ARMOUR = 'rs:khazard_armour';
/** 377's khazard_cellkeys. */
export const CELL_KEYS = 'rs:khazard_cell_keys';
export const KHALI_BREW = 'rs:khali_brew';
export const BEER = 'rs:beer';
export const COINS = 'rs:coins';

/**
 * General Khazard's chathead mood: 377's general_khazard.mesanim `skull`, seqs 558-561 (chatskull1-4), which the
 * engine's Emote calls UNKOWN_CREATURE. On film the skull turns and its jaw moves (nptASzjG_Xk at 4:15).
 */
export const SKULL = Emote.UNKOWN_CREATURE;

/** 377's ^arena_lower_coord to ^arena_upper_coord: the arena floor, where the fights count. */
export const ARENA: Area = { x: 2581, y: 3151, w: 26, h: 21, level: 0 };

export const inArena = (at: Position): boolean => areaContains(ARENA, at);

/** The quest's stage as 377's varp has it: 14 or 15 once complete. */
export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    if (quest.complete) {
        return quest.metadata.defeatedGeneral ? Stage.completeDefeatedGeneral : Stage.complete;
    }
    return quest.progress as number;
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** 377's queue arena_quest_complete: the stage moves on by two, to 14, or to 15 for a player who killed the General. */
export const completeQuest = (player: Player): void => {
    player.getQuest(QUEST_ID).metadata.defeatedGeneral = stageOf(player) === Stage.defeatedGeneral;
    player.setQuestProgress(QUEST_ID, 'complete');
};

/** 377's ~wearing_khazard_armour: both pieces worn. */
export const wearsKhazardArmour = (player: Player): boolean =>
    player.isItemEquipped(KHAZARD_HELMET) && player.isItemEquipped(KHAZARD_ARMOUR);

/** Carried or worn, as 377's inv_total(inv) and inv_total(worn) together (the chest does not look in the bank). */
export const hasOnPerson = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.isItemEquipped(itemKey);

export const carried = (player: Player, itemKey: string): number => player.inventory.amount(gameId(itemKey));

/** How long an item that did not fit the inventory lies on the ground for its owner. */
const DROPPED_TICKS = 300;

/** Gives an item, or puts it on the ground under the player for them when the inventory is full (inv_add's overflow). */
export const giveOrDrop = (player: Player, itemKey: string, amount = 1): void => {
    const itemId = gameId(itemKey);
    if (player.giveItem({ itemId, amount })) {
        return;
    }
    player.instance.spawnWorldItem({ itemId, amount }, player.position.copy(), { owner: player, expires: DROPPED_TICKS });
};

/** RuneScript's distance: the most tiles apart on either axis. */
export const tilesApart = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
    Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** RuneScript's npc_find(coord, npc, distance, 0): the living one of a kind nearest a tile, of those the player can see within `distance`. */
export const npcNearTile = (player: Player, at: { x: number; y: number }, npcKey: string, distance: number): Npc | undefined =>
    activeWorld.npcList
        .filter(
            (npc): npc is Npc =>
                !!npc &&
                npc.key === npcKey &&
                npc.exists &&
                !isDying(npc) &&
                npc.visibleTo(player) &&
                npc.position.level === player.position.level &&
                tilesApart(npc.position, at) <= distance,
        )
        .sort((a, b) => tilesApart(a.position, at) - tilesApart(b.position, at))[0];

/** The same from where the player stands. */
export const npcNear = (player: Player, npcKey: string, distance: number): Npc | undefined =>
    npcNearTile(player, player.position, npcKey, distance);

/** A tile on the ground floor. */
export const tile = (x: number, y: number): Position => new Position(x, y, 0);
