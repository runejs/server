import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The Tourist Trap as Jagex remade it on 30 October 2006, the day before our cache. The ways of it are Lost City 377's quest_desertrescue, which is of
 * the quest before that; the words Old School's, wherever Lost City or the RuneScape wiki has them too; the scenes the cache's own. What must be so,
 * line by line, and from where: plans/server/review/quest-the-tourist-trap.md, and research's page beside it.
 *
 * UNVERIFIED (MF-201): that Old School's words are those of 2006, but for the lines Lost City has too, and all faces, which are Lost City's. A film of the
 * quest from between 30 October 2006 and the summer of 2007 would settle it.
 */
export const QUEST_ID = 'rs:the_tourist_trap';

/** Varp 197, desertrescue. */
const VARP = 197;
export const Stage = {
    notStarted: 0,
    started: 1,
    approachedCaptain: 3,
    killedCaptain: 4,
    inCamp: 5,
    spokeToSlave: 6,
    freedSlave: 7,
    hasClothes: 8,
    inMine: 9,
    wantsPineapple: 10,
    hasBedabinKey: 11,
    hasPlans: 12,
    mayUseAnvil: 13,
    madeTip: 14,
    madeDart: 15,
    learnedDarts: 16,
    gavePineapple: 17,
    rodeCart: 18,
    caughtAna: 19,
    anaInCart: 20,
    anaAcross: 21,
    anaOnLift: 22,
    anaUp: 23,
    anaFromWinch: 24,
    anaOnWagon: 25,
    escaped: 26,
    savedAna: 27,
    firstSkill: 28,
} as const;
const COMPLETE = 30;

/** Where Ana is, when she is neither at her rock nor in the player's arms: one place at a time, so that there are never two of her. */
export type AnasPlace = 'mineCart' | 'lift' | 'winch' | 'wagon';
/** The coins bet on the captain's fall, and none any more once it is paid. */
export type Bet = 5 | 10 | 15 | 20;

/** What the quest saves besides its stage. */
export interface TouristTrapState {
    ana?: AnasPlace;
    /** The wagon has taken the two of them out. */
    isOut: boolean;
    /** The driver is ready to go. */
    driverWaits: boolean;
    bet?: Bet;
    isPaid: boolean;
    /** How often the captain has had them seen to: the men lose patience by it. */
    timesPunished: number;
    seeksBhasim: boolean;
    knowsOfBhasim: boolean;
    knowsOfSailing: boolean;
    mayEnterTent: boolean;
    /** Failed tries at the slave's chains, and at the mine cart. */
    picks: number;
    rides: number;
    /** Both of Irena's skills are chosen, and only her last word is missing. */
    hasChosen: boolean;
    hasMetAna: boolean;
}
const UNTOUCHED: TouristTrapState = {
    isOut: false,
    driverWaits: false,
    isPaid: false,
    timesPunished: 0,
    seeksBhasim: false,
    knowsOfBhasim: false,
    knowsOfSailing: false,
    mayEnterTent: false,
    picks: 0,
    rides: 0,
    hasChosen: false,
    hasMetAna: false,
};

export const stateOf = (player: Player): TouristTrapState => ({ ...UNTOUCHED, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<TouristTrapState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
export const isUnderWay = (player: Player): boolean => stageOf(player) >= Stage.started && !isDone(player);
/**
 * On to a stage, for whoever is on the quest and not so far yet: never back, and nothing for somebody Irena has not asked. What is lost on the way is
 * found again without it, so a key or a barrel from elsewhere does no harm.
 */
export const reaches = (player: Player, stage: number): void => {
    if (isUnderWay(player) && stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const METAL_KEY = 'rs:metal_key';
export const CELL_KEY = 'rs:cell_door_key';
export const IRON_KEY = 'rs:wrought_iron_key';
export const BEDABIN_KEY = 'rs:bedabin_key';
export const PLANS = 'rs:technical_plans';
export const DART_TIP = 'rs:prototype_dart_tip';
export const DART = 'rs:prototype_dart';
export const PINEAPPLE = 'rs:tenti_pineapple';
export const BARREL = 'rs:barrel';
export const ANA_IN_BARREL = 'rs:ana_in_a_barrel';
export const COINS = 'rs:coins';

export const carries = (player: Player, key: string): boolean => player.inventory.has(key);
export const owns = (player: Player, key: string): boolean => carries(player, key) || player.bank.has(key);
export const holdsAna = (player: Player): boolean => carries(player, ANA_IN_BARREL);
export const anasPlace = (player: Player): AnasPlace | 'carried' | 'rock' =>
    stateOf(player).ana ?? (owns(player, ANA_IN_BARREL) ? 'carried' : 'rock');

/** Caught: she is back at her rock, wherever she was, and the driver goes nowhere. */
export const losesAna = (player: Player): void => update(player, { ana: undefined, isOut: false, driverWaits: false });

// --- What lasts for a while, and is each player's own ---

const until = (): { set: (player: Player, ticks: number) => void; isOn: (player: Player) => boolean } => {
    const ends = new WeakMap<Player, number>();
    const isOn = (player: Player): boolean => (ends.get(player) ?? 0) > activeWorld.currentTick;
    return {
        isOn,
        set: (player, ticks) => {
            ends.set(player, activeWorld.currentTick + ticks);
            player.sendQuestVarps(QUEST_ID);
            void activeWorld.ticks(ticks).then(() => {
                if (player.inWorld && !isOn(player)) {
                    player.sendQuestVarps(QUEST_ID);
                }
            });
        },
    };
};
/** The bars of the cell's window, bent for 1,000 ticks (Old School's page of them). */
export const bentBars = until();
export const BENT_FOR = 1000;
/** The slave on his way out in the player's clothes, for 200 ticks (Lost City's measure of Old School). */
export const slaveAtLarge = until();
export const AT_LARGE_FOR = 200;

/** Varp 907, by Jagex's names: tourtrap_qip_... */
const Varbit = {
    cellWall: 2801,
    slave: 2803,
    ana: 2805,
    irena: 2807,
    winchBarrel: 2808,
    wagon: 2809,
};
export const touristTrapVarps: QuestVarps = (quest, player) => {
    const ana = quest.complete ? 'rock' : anasPlace(player);
    const isHome = !quest.complete && Number(quest.progress) >= Stage.savedAna;
    return [
        { varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) },
        { varbit: Varbit.cellWall, value: bentBars.isOn(player) ? 1 : 0 },
        { varbit: Varbit.slave, value: slaveAtLarge.isOn(player) ? 1 : 0 },
        // Done, she is at her rock again (Old School's page of her)
        { varbit: Varbit.ana, value: ana === 'rock' && !isHome ? 0 : 1 },
        { varbit: Varbit.irena, value: isHome || quest.complete ? 1 : 0 },
        { varbit: Varbit.winchBarrel, value: ana === 'winch' ? 1 : 0 },
        { varbit: Varbit.wagon, value: ana === 'wagon' ? 1 : 0 },
    ];
};
