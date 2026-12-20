import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Dragon Slayer, which was not reworked before 2007: 2004scape's quest_dragon scripts and the NPC scripts its varps
 * touch (guild_master, oziach, oracle, duke_horacio, klarense, cabin_boy_jenkins, ned, general_bentnoze, npc_combat,
 * levelrequire), which Lost City 377 carries over unchanged but for its 30 steel nails a plank (377's "quest fixes"
 * commit) and the reward scroll's lines; 377's dragon_journal.rs2 for the journal.
 *
 * Stages are 2004scape's `dragonquest` varp values; its ^dragon_complete, 10, is the quest's `complete` here. The
 * Karamja ship reads stages 2 to 10 (f2p-quest-states.ts): from Oziach to the dragon's death the sailors hear of
 * Crandor. The quest's other varps are kept in the quest's metadata ({@link DragonState}).
 */
export const QUEST_ID = 'rs:dragon_slayer';

export const Stage = {
    notStarted: 0,
    /** The Guildmaster sent the player to Oziach. */
    spokenToGuildmaster: 1,
    /** Oziach told of Elvarg: the map pieces, the ship and the shield are to be found. */
    spokenToOziach: 2,
    /** Klarense sold the Lady Lumbridge. */
    boughtShip: 3,
    /** The hole in her hold is patched. */
    repairedShip: 7,
    /** Ned has the map and will sail her. */
    nedGivenMap: 8,
    /** The ship came to grief on Crandor. */
    sailedToCrandor: 9,
} as const;

/** ^dragon_complete. */
export const DRAGON_COMPLETE = 10;

/** `dragon_oracle`: what the player knows of the Oracle's map piece. */
export const Oracle = {
    unknown: 0,
    /** Oziach named the Oracle. */
    knowsAboutOracle: 1,
    /** The Oracle told her rhyme. */
    spokenToOracle: 2,
    /** The magic door took the four things, and opens freely now. */
    throughTheDoor: 3,
} as const;

/** Planks the hole takes (`dragonquestvar` counts them). */
export const PLANKS_NEEDED = 3;
/** Steel nails each plank takes: 30 in Lost City 377 (its "quest fixes" commit), 4 in 2004scape. */
export const NAILS_PER_PLANK = 30;
/** Klarense's price for the Lady Lumbridge. */
export const SHIP_PRICE = 2000;
/** Wormbrain's price for his map piece. */
export const WORMBRAIN_PRICE = 10000;
/** The reward: stat_advance(strength, 186500) and stat_advance(defence, 186500). */
export const REWARD_XP = 18650;

// NPCs, by key: the Ned of Draynor (918) and the Ned who sails the ship (743) are different NPCs
export const GUILDMASTER = 'rs:guild_master';
export const OZIACH = 'rs:oziach';
export const ORACLE = 'rs:oracle';
export const DUKE_HORACIO = 'rs:duke_horacio';
export const KLARENSE = 'rs:klarense';
export const JENKINS = 'rs:cabin_boy_jenkins';
export const NED = 'rs:ned:918';
export const SHIP_NED = 'rs:ned';
export const WORMBRAIN = 'rs:wormbrain';
export const ELVARG = 'rs:elvarg';
export const BENTNOZE = ['rs:general_bentnoze', 'rs:general_bentnoze:4493'];
export const MAZE_RAT = 'rs:giant_rat:748';
export const MAZE_GHOST = 'rs:ghost:749';
export const MAZE_SKELETON = 'rs:skeleton:750';
export const MAZE_ZOMBIE = 'rs:zombie:751';
export const MAZE_DEMON = 'rs:lesser_demon:752';
export const MELZAR = 'rs:melzar_the_mad';

// Items, by key (2004scape's mappart1 is Melzar's, mappart2 Wormbrain's, mappart3 the Dwarven Mine's)
export const MELZARS_MAP_PART = 'rs:map_part';
export const WORMBRAINS_MAP_PART = 'rs:map_part:1536';
export const MINE_MAP_PART = 'rs:map_part:1537';
export const CRANDOR_MAP = 'rs:crandor_map';
export const MAZE_KEY = 'rs:maze_key';
export const RED_KEY = 'rs:key:1543';
export const ORANGE_KEY = 'rs:key:1544';
export const YELLOW_KEY = 'rs:key:1545';
export const BLUE_KEY = 'rs:key:1546';
export const MAGENTA_KEY = 'rs:key:1547';
export const GREEN_KEY = 'rs:key:1548';
export const ANTI_DRAGON_SHIELD = 'rs:anti_dragon_shield';
export const PLANK = 'rs:plank';
export const STEEL_NAILS = 'rs:steel_nails';
export const HAMMER = 'rs:hammer';
export const COINS = 'rs:coins';
export const WIZARDS_MIND_BOMB = 'rs:wizards_mind_bomb';
export const UNFIRED_BOWL = 'rs:unfired_bowl';
export const LOBSTER_POT = 'rs:lobster_pot';
export const SILK = 'rs:silk';
export const RUNE_PLATEBODY = 'rs:rune_platebody';

/** The quest's saved state besides the stage: 2004scape's other dragon varps. */
export interface DragonState {
    /** dragon_oracle. */
    oracle: number;
    /** dragon_shield: Oziach named the Duke for the shield. */
    knowsAboutShield: boolean;
    /** dragon_goblin: Oziach named the goblins for the third piece. */
    knowsAboutGoblin: boolean;
    /** dragon_wall: the secret passage from Crandor to Karamja is known. */
    knowsTheWall: boolean;
    /** dragon_ned_hired. */
    nedHired: boolean;
    /** dragonquestvar: planks in the hole of the ship's hold, up to three. */
    planks: number;
}

export const stateOf = (player: Player): DragonState => {
    const metadata = player.getQuest(QUEST_ID).metadata;
    return {
        oracle: metadata.oracle ?? Oracle.unknown,
        knowsAboutShield: metadata.knowsAboutShield ?? false,
        knowsAboutGoblin: metadata.knowsAboutGoblin ?? false,
        knowsTheWall: metadata.knowsTheWall ?? false,
        nedHired: metadata.nedHired ?? false,
        planks: metadata.planks ?? 0,
    };
};

export const updateState = (player: Player, changes: Partial<DragonState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** The stage as 2004scape's varp holds it: 10 once complete. */
export const varpOf = (stage: number | 'complete'): number => (stage === 'complete' ? DRAGON_COMPLETE : stage);

/** The stage's varp value for the player. */
export const dragonquest = (player: Player): number => varpOf(stageOf(player));

/** `~quest_dragon_getting_map_parts`: from Oziach's tale until Ned has the map. */
export const gettingMapParts = (stage: number): boolean => stage >= Stage.spokenToOziach && stage < Stage.nedGivenMap;

/** Whether Oziach has told the player all three things (the Oracle, the shield, the goblin). */
export const toldEverything = (state: Pick<DragonState, 'oracle' | 'knowsAboutShield' | 'knowsAboutGoblin'>): boolean =>
    state.oracle >= Oracle.knowsAboutOracle && state.knowsAboutShield && state.knowsAboutGoblin;

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

/** How many of an item the player carries. */
export const carried = (player: Player, itemKey: string): number => player.inventory.amount(gameId(itemKey));

export const wears = (player: Player, itemKey: string): boolean => player.equipment.items.some(item => item?.itemId === gameId(itemKey));

/** 2004scape's `~obj_gettotal`: carried, banked or worn. */
export const ownsAnywhere = (player: Player, itemKey: string): boolean =>
    carries(player, itemKey) || player.bank.has(itemKey) || wears(player, itemKey);

/** How long an item that did not fit the inventory, or a monster's quest drop, lies on the ground (^lootdrop_duration). */
export const LOOT_TICKS = 200;

/** Gives an item, or puts it on the ground under the player for them when the inventory is full (inv_add's overflow). */
export const giveOrDrop = (player: Player, itemKey: string, amount = 1): void => {
    const itemId = gameId(itemKey);
    if (player.giveItem({ itemId, amount })) {
        return;
    }
    player.instance.spawnWorldItem({ itemId, amount }, player.position.copy(), { owner: player, expires: LOOT_TICKS });
};

/** RuneScript's distance: the most tiles apart on either axis. */
export const tilesApart = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
    Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** 2004scape's `npc_find(coord, …, distance, 0)`: the nearest NPC of a kind within `distance` of a tile. */
export const nearestNpc = (at: Position, npcs: Npc[], distance: number): Npc | null =>
    npcs
        .filter(npc => npc.exists && npc.position.level === at.level && tilesApart(npc.position, at) <= distance)
        .sort((a, b) => tilesApart(a.position, at) - tilesApart(b.position, at))[0] ?? null;
