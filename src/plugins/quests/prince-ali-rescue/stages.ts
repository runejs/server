import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Prince Ali Rescue, which was not reworked before 2007: 2004scape's quest_prince and the Al Kharid and Draynor NPC
 * scripts (hassan, osman, leela, joe_guard, jail_guard, lady_keli, prince_ali, ned, aggie) for the logic, the dialogue
 * and the moods; 2009scape's PrinceAliRescue for the journal, which 2004scape has none of.
 *
 * Stages are 2004scape's `princequest` varp (quest_prince.constant), which the toll gate reads through
 * f2p-quest-states (a friend of Al-Kharid from ^prince_saved on). Its ^prince_complete, 110, is the quest's
 * `complete` here.
 */
export const QUEST_ID = 'rs:prince_ali_rescue';

export const Stage = {
    notStarted: 0,
    /** Hassan sent the player to Osman. */
    started: 10,
    /** Osman told the player what the rescue needs. */
    spokenOsman: 20,
    /** Leela has seen the key and the disguise. */
    prepFinished: 30,
    /** Joe the door guard is drunk. */
    guardDrunk: 40,
    /** Lady Keli is tied up in a cupboard. */
    tiedKeli: 50,
    /** The prince escaped in his disguise. */
    saved: 100,
} as const;

/** 2004scape's `prince_keystatus`, kept in the quest's metadata. */
export const KeyStatus = {
    none: 0,
    /** Osman had a key made from the print; Leela holds it for the player. */
    made: 1,
    /** Leela handed it over. */
    claimed: 2,
} as const;
export type KeyStatusValue = (typeof KeyStatus)[keyof typeof KeyStatus];

export const HASSAN = 'rs:hassan';
export const OSMAN = 'rs:osman';
export const LEELA = 'rs:leela';
export const JOE = 'rs:joe:916';
export const JAIL_GUARD = 'rs:jail_guard:917';
export const LADY_KELI = 'rs:lady_keli';
export const PRINCE_ALI = 'rs:prince_ali';
/** The prince in Keli's clothes: 921, which has no options. */
export const DISGUISED_PRINCE = 'rs:prince_ali:921';
export const NED = 'rs:ned:918';

export const KEY_PRINT = 'rs:key_print';
/** The grey wig Ned makes (2421). */
export const PLAIN_WIG = 'rs:wig:2421';
/** The wig dyed blonde (2419): the cache calls both "Wig". */
export const BLONDE_WIG = 'rs:wig';
export const PASTE = 'rs:paste';
export const BRONZE_KEY = 'rs:bronze_key';
export const PINK_SKIRT = 'rs:pink_skirt';
export const ROPE = 'rs:rope';
export const SOFT_CLAY = 'rs:soft_clay';
export const BRONZE_BAR = 'rs:bronze_bar';
export const BALL_OF_WOOL = 'rs:ball_of_wool';
export const ASHES = 'rs:ashes';
export const POT_OF_FLOUR = 'rs:pot_of_flour';
export const REDBERRIES = 'rs:redberries';
export const BUCKET_OF_WATER = 'rs:bucket_of_water';
export const JUG_OF_WATER = 'rs:jug_of_water';
export const YELLOW_DYE = 'rs:yellow_dye';
export const BEER = 'rs:beer';
export const COINS = 'rs:coins';

/** How long an item that did not fit the inventory lies on the ground for its owner. */
const DROPPED_TICKS = 300;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** Between the stages given, `from` included and `to` not; never once complete. */
export const stageBetween = (player: Player, from: number, to: number): boolean => {
    const stage = stageOf(player);
    return stage !== 'complete' && stage >= from && stage < to;
};

export const keyStatusOf = (player: Player): KeyStatusValue => player.getQuest(QUEST_ID).metadata.keyStatus ?? KeyStatus.none;

export const setKeyStatus = (player: Player, status: KeyStatusValue): void => {
    player.getQuest(QUEST_ID).metadata.keyStatus = status;
};

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

/** 2004scape's `~obj_gettotal` for the key: carried or banked. */
export const ownsKey = (player: Player): boolean => player.inventory.has(BRONZE_KEY) || player.bank.has(BRONZE_KEY);

/** Gives an item, or puts it on the ground at `where` for the player when the inventory is full. */
export const giveOrDrop = (player: Player, itemKey: string, where: Position, amount = 1): void => {
    const given = amount === 1 ? player.giveItem(itemKey) : player.giveItem({ itemId: gameId(itemKey), amount });
    if (!given) {
        player.instance.spawnWorldItem({ itemId: gameId(itemKey), amount }, where.copy(), { owner: player, expires: DROPPED_TICKS });
    }
};

/** RuneScript's distance: the most tiles apart on either axis. */
export const tilesApart = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** 2004scape's `npc_find(coord, …, distance, 0)`: the nearest NPC of a kind within `distance` of the player. */
export const nearestNpc = (player: Player, npcs: Npc[], distance: number): Npc | null =>
    npcs
        .filter(npc => npc.exists && npc.position.level === player.position.level && tilesApart(npc.position, player.position) <= distance)
        .sort((a, b) => tilesApart(a.position, player.position) - tilesApart(b.position, player.position))[0] ?? null;
