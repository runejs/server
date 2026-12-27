import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isDying } from '@plugins/combat/core/combat-state';

/**
 * Shield of Arrav, which was not reworked before 2007: Lost City 377's quest_blackarmgang (its journal too, which
 * 2004scape has none of) and the Varrock NPC scripts (reldo, baraek, straven, katrine, tramp, weaponsmaster, curator,
 * king_roald) for the logic, the dialogue and the moods. They are 2004scape's scripts with named stages.
 *
 * The quest has two routes and two varps: `phoenixgang` (Reldo, the book, Baraek, Straven, Jonny the Beard's report)
 * and `blackarmgang` (Charlie the tramp, Katrine, two Phoenix crossbows). A player may be on both until joining one
 * gang, which shuts the other: the journal shows both, Reldo still offers his quest to a Black Arm. Here both live in
 * the quest's one progress number, the Black Arm stage in the hundreds and the Phoenix stage below (302 is a Black Arm
 * who has read the book), so a save keeps both and the quest tab's colour comes out as 377's quests.rs2 has it: red
 * until either gang's route starts, yellow while under way, green once either is complete. The completed route,
 * which the journal and the gangs still go by, is kept in the quest's metadata.
 */
export const QUEST_ID = 'rs:shield_of_arrav';

/** 377's `phoenixgang` (quest_blackarmgang.constant; its ^phoenixgang_complete, 10, is the quest's `complete`). */
export const Phoenix = {
    notStarted: 0,
    /** Reldo told of the book. */
    started: 1,
    readBook: 2,
    /** Reldo sent the player to Baraek. */
    spokenReldo: 3,
    /** Baraek, paid 20 coins, told of the hideout. */
    spokenBaraek: 4,
    /** Straven wants Jonny the Beard's intelligence report. */
    spokenStraven: 8,
    joined: 9,
    complete: 10,
} as const;

/** 377's `blackarmgang` (its ^blackarmgang_complete, 4, is the quest's `complete`). */
export const BlackArm = {
    notStarted: 0,
    /** The tramp sent the player to Katrine. */
    started: 1,
    /** Katrine wants two Phoenix crossbows. */
    spokenKatrine: 2,
    joined: 3,
    complete: 4,
} as const;

/** The two varps' values for one player. */
export interface Gangs {
    phoenix: number;
    blackArm: number;
}

export type Gang = 'phoenix' | 'blackArm';

/** How the two stages share the progress number: the Black Arm stage counts in these. */
const BLACK_ARM_UNIT = 100;

/** The progress number for the two stages, while the quest is under way. */
export const progressFor = ({ phoenix, blackArm }: Gangs): number => blackArm * BLACK_ARM_UNIT + phoenix;

/**
 * The two stages a progress number holds; a completed quest is complete on the route it was finished by. Straven once took the report from
 * Black Arms too, and there are saves of players in both gangs: they are Phoenixes, as 377 has it, which asks for that gang first everywhere
 * and finishes the quest as one of them. What they carry they keep, and with both halves they need nobody still.
 */
export const gangsFor = (progress: number | 'complete', completedAs: Gang | undefined): Gangs => {
    if (progress === 'complete') {
        return completedAs === 'blackArm' ? { phoenix: 0, blackArm: BlackArm.complete } : { phoenix: Phoenix.complete, blackArm: 0 };
    }
    const [phoenix, blackArm] = [progress % BLACK_ARM_UNIT, Math.floor(progress / BLACK_ARM_UNIT)];
    const isInBoth = phoenix >= Phoenix.joined && blackArm >= BlackArm.joined;
    return { phoenix, blackArm: isInBoth ? BlackArm.notStarted : blackArm };
};

export const gangsOf = (player: Player): Gangs => {
    const quest = player.getQuest(QUEST_ID);
    return gangsFor(quest.complete ? 'complete' : (quest.progress as number), quest.metadata.completedAs);
};

export const setPhoenix = (player: Player, phoenix: number): void =>
    player.setQuestProgress(QUEST_ID, progressFor({ ...gangsOf(player), phoenix }));

export const setBlackArm = (player: Player, blackArm: number): void =>
    player.setQuestProgress(QUEST_ID, progressFor({ ...gangsOf(player), blackArm }));

/** A Phoenix: joined, or the quest completed as one. */
export const isPhoenix = (player: Player): boolean => gangsOf(player).phoenix >= Phoenix.joined;

export const isBlackArm = (player: Player): boolean => gangsOf(player).blackArm >= BlackArm.joined;

/** 377's queue blackarmgang_quest_complete: the Phoenix route if the player is a Phoenix, else the Black Arm one. */
export const completeQuest = (player: Player): void => {
    player.getQuest(QUEST_ID).metadata.completedAs = gangsOf(player).phoenix === Phoenix.joined ? 'phoenix' : 'blackArm';
    player.setQuestProgress(QUEST_ID, 'complete');
};

export const isComplete = (player: Player): boolean => player.getQuest(QUEST_ID).complete;

export const RELDO = ['rs:reldo:2661', 'rs:reldo'];
export const BARAEK = 'rs:varrock_baraek';
/** Charlie, the red-haired tramp at the Black Arm Gang's alley (641; another Tramp is 11). */
export const TRAMP = 'rs:tramp:641';
export const KATRINE = 'rs:katrine';
export const WEAPONSMASTER = 'rs:weaponsmaster';
export const STRAVEN = 'rs:straven';
export const CURATOR = 'rs:curator';
export const KING_ROALD = 'rs:king_roald';

/** "The Shield of Arrav" by A. R. Wright (757, a Book to the cache). */
export const BOOK = 'rs:book';
/** Jonny the Beard's intelligence report (761, a Scroll to the cache). */
export const REPORT = 'rs:scroll';
/** The key to the Phoenix Gang's weapon store (759). */
export const WEAPON_STORE_KEY = 'rs:key:759';
export const PHOENIX_CROSSBOW = 'rs:phoenix_crossbow';
/** The half in the Phoenix Gang's chest (763, 377's arravshield1). */
export const PHOENIX_HALF = 'rs:broken_shield';
/** The half in the Black Arm Gang's cupboard (765, 377's arravshield2). */
export const BLACK_ARM_HALF = 'rs:broken_shield:765';
export const CERTIFICATE = 'rs:certificate';
export const COINS = 'rs:coins';

export const carried = (player: Player, itemKey: string): number => player.inventory.amount(gameId(itemKey));

/** Carried or banked, as 377's inv_total(inv) and inv_total(bank) together. */
export const owns = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.bank.has(itemKey);

/** RuneScript's npc_find(coord, npc, distance, 0): the nearest living one of a kind within `distance` of the player. */
export const npcNear = (player: Player, npcKey: string, distance: number): Npc | undefined => {
    const apart = (npc: Npc) => Math.max(Math.abs(npc.position.x - player.position.x), Math.abs(npc.position.y - player.position.y));
    return activeWorld
        .findNpcsByKey(npcKey, player.instance.instanceId)
        .filter(npc => npc.exists && !isDying(npc) && npc.position.level === player.position.level && apart(npc) <= distance)
        .sort((a, b) => apart(a) - apart(b))[0];
};

/**
 * The gangs' doors stand open from the message on: iWb7Oj_H8bs (19 November 2007) 1:58.0 to 1:59.7 and 4:45.9 to 4:47.8, three
 * ticks each, where the player has the door's own tile to step onto first, and 2:46.0 to 2:47.2, two, where not.
 *
 * UNVERIFIED (CW-110): the film is a year after our cache. Lost City 377 opens the door as the player goes through it, two ticks
 * after the message. A film of 2006 would settle it.
 *
 * All three sound alike, and not as other doors: XUJMpARk6BI (26 February 2013) 6:35.2, 13:19.6, 14:43.7; OSRS recording 1710 for the
 * weapon store's (t101) and the Black Arms' (t226).
 */
export const GANG_DOOR = { opensAtOnce: true, sound: 'rs:sound/nicedoor_open' };
