import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Pirate's Treasure, which was not reworked before 2007: 2004scape's quest_hunt scripts (redbeard_frank, luthas,
 * banana_crate, food_store, pirate_message, dig) and wydin.rs2 for the logic, the dialogue and the moods; Lost City
 * 377's hunt_journal.rs2 (from OSRS recordings) for the journal, which 2004scape has none of. Where the 435 cache has
 * what 2004scape lacks, OSRS's transcript decides: the crate's Fill, and the Gardener (1217, level 4, Attack) who
 * defends the flowers in place of 2004scape's Wyson, whom the 435 gives no Attack.
 *
 * Stages are 2004scape's `hunt` varp; its ^hunt_complete, 4, is the quest's `complete` here. The travel plugins read
 * stage 2 (f2p-quest-states.ts): from it the customs officer knows the player as a plantation worker.
 */
export const QUEST_ID = 'rs:pirates_treasure';

export const Stage = {
    notStarted: 0,
    /** Redbeard Frank wants Karamja rum for his tale of the treasure. */
    fetchRum: 1,
    /** Frank has the rum and gave Hector's chest key. */
    receivedKey: 2,
    /** The pirate message from Hector's chest has been read. */
    readNote: 3,
} as const;

export const REDBEARD_FRANK = 'rs:redbeard_frank';
export const LUTHAS = 'rs:luthas';
export const WYDIN = 'rs:wydin';
/** The Gardener who attacks the digger: 1217, level 4 (OSRS's and 2009scape's). */
export const GARDENER = 'rs:gardener';

export const KARAMJAN_RUM = 'rs:karamjan_rum';
/** Hector's chest key: 432 (2004scape's chest_key), not the other chest keys. */
export const CHEST_KEY = 'rs:chest_key';
export const PIRATE_MESSAGE = 'rs:pirate_message';
export const BANANA = 'rs:banana';
export const WHITE_APRON = 'rs:white_apron';
export const SPADE = 'rs:spade';
export const COINS = 'rs:coins';
export const GOLD_RING = 'rs:gold_ring';
export const EMERALD = 'rs:emerald';
/** One-Eyed Hector's casket, the 22 May 2006 rework's treasure (item 7956). */
export const CASKET = 'rs:casket:7956';

/** Luthas's pay for a full crate. */
export const CRATE_PAY = 30;
/** Bananas to a full crate. */
export const CRATE_SIZE = 10;

/** 2004scape's human_pickuptable, played putting something in a crate or taking it out. */
export const PICKUP_TABLE = 832;

/** The bits of 2004scape's hunt_store_employed: the plantation (0) and Wydin's food store (1). */
export const Employer = {
    plantation: 1,
    foodStore: 2,
} as const;

/** Where the player's rum is: 2004scape's crate_rum. */
export const CrateRum = {
    none: 0,
    /** In Luthas's crate on Karamja. */
    inCrate: 1,
    /** Shipped to Wydin's back room. */
    shipped: 2,
} as const;

/** The quest's saved state besides the stage: 2004scape's three other varps, and whether the gardener came. */
export interface HuntState {
    /** hunt_store_employed, a bit for each employer. */
    employed: number;
    /** crate_bananas. */
    crateBananas: number;
    /** crate_rum. */
    crateRum: number;
    /** The gardener has come at the player once for digging up his flowers. */
    gardenerCame: boolean;
}

export const stateOf = (player: Player): HuntState => {
    const metadata = player.getQuest(QUEST_ID).metadata;
    return {
        employed: metadata.employed ?? 0,
        crateBananas: metadata.crateBananas ?? 0,
        crateRum: metadata.crateRum ?? CrateRum.none,
        gardenerCame: metadata.gardenerCame ?? false,
    };
};

export const updateState = (player: Player, changes: Partial<HuntState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

export const worksFor = (state: Pick<HuntState, 'employed'>, employer: number): boolean => (state.employed & employer) !== 0;

export const employ = (player: Player, employer: number): void => updateState(player, { employed: stateOf(player).employed | employer });

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

/** How many of an item the player carries. */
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
