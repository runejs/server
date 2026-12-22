import { gameId } from '@engine/config/item-keys';
import type { QuestKey, QuestVarps } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Black Knights' Fortress as the 7 August 2006 rework left it (the OSRS wiki's Changes: "The quest underwent a major
 * rework, with graphical updates and changes to dialogue"), which the 435 cache of 31 October 2006 carries: the
 * dossier (9589, and 9590 held while reading it), the Broken cauldron on the quest's scroll (9591), the cauldron that
 * changes for the player who spoils it (17163 by varbit 2494) and the rework's animations, spot animations, sounds and
 * the Ruined Potion jingle. Sir Amik Varze in Falador's castle sends a player of 12 quest points to spy on the Black
 * Knights, who gets into their fortress north of Falador dressed as one of its guards, overhears the witch's plan for
 * an invincibility potion through a grill, and spoils it with an ordinary cabbage thrown down onto her cauldron.
 *
 * The lines are the rework's: the OSRS wiki's transcript of the quest, with 2009scape's BlackKnightsFortress where the
 * transcript is silent; the logic is 2004scape's (quest_blackknight.rs2, fortress_guard.rs2, sir_amik_varze.rs2) where
 * the rework kept it, and its stages are 2004scape's `spy` varp, which saves keep: its 4 (^blackknight_complete) is the
 * quest's `complete` here.
 */
export const QUEST_ID = 'rs:black_knights_fortress';

export const Stage = {
    notStarted: 0,
    /** Sir Amik sent the player to find out what the Black Knights' secret weapon is, with the dossier. */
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
 * cache), the witch (611), Greldo (612) and the witch's cat (4607, the rework's).
 */
export const CAPTAIN = 'rs:black_knight_captain';
export const WITCH = 'rs:witch:611';
export const GRELDO = 'rs:greldo';
export const BLACK_CAT = 'rs:black_cat';

/** The guard's uniform: 2004scape and 2009scape check the worn hat and torso for exactly these. */
export const BRONZE_MED_HELM = 'rs:bronze_med_helm';
export const IRON_CHAINBODY = 'rs:iron_chainbody';
/** An ordinary cabbage (1965) wrecks the potion; the Draynor Manor cabbage (1967) is the one the witch wants. */
export const CABBAGE = 'rs:cabbage';
export const DRAYNOR_CABBAGE = 'rs:cabbage:1967';
export const COINS = 'rs:coins';
export const REWARD_COINS = 2500;
/** Sir Amik's dossier on the case (9589, Read and Destroy), given as the quest starts. */
export const DOSSIER = 'rs:dossier';
/** The quest's scroll shows the Broken cauldron (9591, Jagex's bkfortress_cauldron_broken). */
export const BROKEN_CAULDRON = 'rs:broken_cauldron';

/**
 * The witch's cauldron below the hole, 17163 (bkf_cauldron_multi) at 3031,3507 on the ground floor: by varbit 2494
 * (spy_cauldron_multi) the cauldron (17161) or, once the potion is spoilt, the sabotaged one (17162,
 * dk_cauldron_sabotaged).
 */
export const CAULDRON_VARBIT = 2494;
export const CAULDRON_SABOTAGED = 1;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number | 'complete'): void => player.setQuestProgress(QUEST_ID, stage);

/** Whether the player has spoilt the potion: the cauldron is the sabotaged one for them from then on. */
export const potionSpoilt = (progress: QuestKey, complete: boolean): boolean =>
    complete || progress === 'complete' || progress >= Stage.sabotaged;

/** The cauldron the player sees, from their progress. */
export const blackKnightsFortressVarps: QuestVarps = quest => [
    { varbit: CAULDRON_VARBIT, value: potionSpoilt(quest.progress, quest.complete) ? CAULDRON_SABOTAGED : 0 },
];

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

/**
 * 2500 coins, at the player's feet if they have no room (2004scape's black_knights_fortress_quest_complete; 2009scape
 * drops them too). Sir Amik's box saying so is his conversation's last line.
 */
export const payReward = (player: Player): void => {
    if (!player.giveItem({ itemId: gameId(COINS), amount: REWARD_COINS })) {
        player.instance.spawnWorldItem({ itemId: gameId(COINS), amount: REWARD_COINS }, player.position.copy(), {
            owner: player,
            expires: DROPPED_TICKS,
        });
    }
};
