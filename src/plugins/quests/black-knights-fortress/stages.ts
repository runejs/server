import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Black Knights' Fortress, as nothing reworked it before 2007: Sir Amik Varze in Falador's castle sends a player of 12
 * quest points to spy on the Black Knights, who get into their fortress north of Falador dressed as one of its guards,
 * overhear the witch's plan for an invincibility potion through a grill, and spoil it with an ordinary cabbage dropped
 * into her cauldron. The scripts are 2004scape's (quest_blackknight.rs2, fortress_guard.rs2, sir_amik_varze.rs2), which
 * Lost City 377 carries over unchanged; the journal is 377's blackknight_journal.rs2.
 *
 * Stages are 2004scape's `spy` varp; its 4 (^blackknight_complete) is the quest's `complete` here.
 */
export const QUEST_ID = 'rs:black_knights_fortress';

export const Stage = {
    notStarted: 0,
    /** Sir Amik sent the player to find out what the Black Knights' secret weapon is. */
    started: 1,
    /** The player overheard the witch at the grill: a normal cabbage would wreck the potion. */
    heardPlan: 2,
    /** The cabbage is in the cauldron; Sir Amik owes the player 2500 coins. */
    sabotaged: 3,
} as const;

/** 2004scape's %qp >= 12 to be given the quest. */
export const QUEST_POINTS_NEEDED = 12;

export const SIR_AMIK = 'rs:sir_amik_varze';
export const FORTRESS_GUARD = 'rs:fortress_guard';
/** The Black Knights inside the fortress, 2004scape's aggressive_black_knight (179). */
export const BLACK_KNIGHT = 'rs:black_knight_aggressive';
/**
 * The voices at the grill, who are never spawned: 610 (2004scape's grillknight, named Black Knight Captain in the 435
 * cache), the witch (611) and Greldo (612).
 */
export const CAPTAIN = 'rs:black_knight_captain';
export const WITCH = 'rs:witch:611';
export const GRELDO = 'rs:greldo';

/** The guard's uniform: 2004scape checks the worn hat and torso for exactly these. */
export const BRONZE_MED_HELM = 'rs:bronze_med_helm';
export const IRON_CHAINBODY = 'rs:iron_chainbody';
/** An ordinary cabbage (1965) wrecks the potion; the Draynor Manor cabbage (1967) is the one the witch wants. */
export const CABBAGE = 'rs:cabbage';
export const DRAYNOR_CABBAGE = 'rs:cabbage:1967';
export const COINS = 'rs:coins';
export const REWARD_COINS = 2500;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number | 'complete'): void => player.setQuestProgress(QUEST_ID, stage);

/** Dressed as a fortress guard: the bronze med helm on the head and the iron chainbody on the body. */
export const disguised = (worn: { head: number | null; torso: number | null }): boolean =>
    worn.head === gameId(BRONZE_MED_HELM) && worn.torso === gameId(IRON_CHAINBODY);

export const wearsDisguise = (player: Player): boolean =>
    disguised({ head: player.getEquippedItem('head')?.itemId ?? null, torso: player.getEquippedItem('torso')?.itemId ?? null });

/** RuneScript's distance: the most tiles apart on either axis. */
export const tilesApart = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
    Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The NPCs of a kind in the player's instance within `distance` of a tile on its level, the nearest first. */
export const npcsNear = (player: Player, npcKey: string, from: Position, distance: number): Npc[] =>
    activeWorld
        .findNpcsByKey(npcKey, player.instance.instanceId)
        .filter(npc => npc.exists && npc.position.level === from.level && tilesApart(npc.position, from) <= distance)
        .sort((a, b) => tilesApart(a.position, from) - tilesApart(b.position, from));

/** How long coins dropped for a player with a full inventory lie there for them. */
const DROPPED_TICKS = 300;

/** 2004scape's black_knights_fortress_quest_complete: 2500 coins, at the player's feet if they have no room. */
export const payReward = (player: Player): void => {
    player.sendMessage('Sir Amik hands you 2500 coins.');
    if (!player.giveItem({ itemId: gameId(COINS), amount: REWARD_COINS })) {
        player.instance.spawnWorldItem({ itemId: gameId(COINS), amount: REWARD_COINS }, player.position.copy(), {
            owner: player,
            expires: DROPPED_TICKS,
        });
    }
};
