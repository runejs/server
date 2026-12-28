import { questProgressOf } from '@engine/action/hook/hook-filters';
import { gameId } from '@engine/config/item-keys';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Death Plateau, from Lost City 377 (quest_death), whose talk Old School's transcript has word for word. What it rests on, line by line:
 * plans/server/review/quest-death-plateau.md.
 *
 * It has two threads that go side by side: the combination to the castle's equipment room, which is the quest's stage (varp 314), and the way
 * up the mountain (varp 315).
 */
export const QUEST_ID = 'rs:death_plateau';

export const Stage = {
    notStarted: 0,
    started: 10,
    askedEohric: 20,
    askedHarold: 30,
    knowsHisWeakness: 40,
    boughtHimAle: 50,
    hasIou: 55,
    hasCombination: 60,
    unlockedDoor: 70,
} as const;
const DONE = 80;

export const WayUp = {
    unknown: 0,
    heardOfSherpa: 1,
    metTenzing: 2,
    metDunstan: 3,
    hasCertificate: 4,
    gaveCertificate: 5,
    gaveSupplies: 6,
    hasMap: 7,
    walked: 8,
} as const;

/** What Harold has to lose when he sits down to play, and the most he keeps of what he wins. */
export const HAROLDS_PURSE = 100;
const HAROLD_KEEPS = 10_000;

interface Particulars {
    wayUp?: number;
    haroldsMoney?: number;
    /** He has had a Blurberry special, and cannot count any more. */
    haroldIsDrunk?: boolean;
    /** He could not pay the last game, and has not yet written what he owes. */
    haroldOwes?: boolean;
    denulthHasMap?: boolean;
    denulthHasCombination?: boolean;
}

type OwnQuest = ReturnType<Player['getQuest']>;

const particulars = (player: Player): Particulars => player.getQuest(QUEST_ID).metadata;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? DONE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === DONE;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

const wayUpIn = ({ complete, metadata }: OwnQuest): number =>
    complete ? WayUp.walked : ((metadata as Particulars).wayUp ?? WayUp.unknown);
export const wayUpOf = (player: Player): number => wayUpIn(player.getQuest(QUEST_ID));
/** Further up the way, for whoever stands at `from`; nothing for anybody else, nor once the quest is done. */
export const comesFrom = (player: Player, from: number, to: number): void => {
    if (isDone(player) || wayUpOf(player) !== from) {
        return;
    }
    particulars(player).wayUp = to;
    player.setQuestProgress(QUEST_ID, stageOf(player));
};

export const deathPlateauVarps: QuestVarps = quest => [
    { varp: 314, value: quest.complete ? DONE : Number(quest.progress) },
    { varp: 315, value: wayUpIn(quest) },
];

export const haroldsMoney = (player: Player): number => particulars(player).haroldsMoney ?? HAROLDS_PURSE;
export const setHaroldsMoney = (player: Player, money: number): void => {
    particulars(player).haroldsMoney = Math.min(money, HAROLD_KEEPS);
};
export const haroldIsDrunk = (player: Player): boolean => particulars(player).haroldIsDrunk === true;
export const getsHaroldDrunk = (player: Player): void => {
    particulars(player).haroldIsDrunk = true;
};

export const owesPlayer = (player: Player): void => {
    particulars(player).haroldOwes = true;
};
export const haroldOwes = (player: Player): boolean => particulars(player).haroldOwes === true;

type Handed = 'denulthHasMap' | 'denulthHasCombination';
export const hasHandedIn = (player: Player, what: Handed): boolean => particulars(player)[what] === true;
export const handsIn = (player: Player, what: Handed): void => {
    particulars(player)[what] = true;
};
/** Ends the quest: what was kept of Harold's table goes with it. */
export const completes = (player: Player): void => {
    const quest = player.getQuest(QUEST_ID);
    if (quest.complete) {
        return;
    }
    for (const key of Object.keys(quest.metadata)) {
        delete quest.metadata[key];
    }
    player.setQuestProgress(QUEST_ID, 'complete');
};

export const DENULTH = 'rs:denulth';
export const EOHRIC = 'rs:eohric';
export const HAROLD = 'rs:harold';
export const DUNSTAN = 'rs:dunstan';
export const SABA = 'rs:saba';
export const TENZING = 'rs:tenzing';

export const COINS = 'rs:coins';
export const IOU = 'rs:iou';
export const COMBINATION = 'rs:combination';
export const SECRET_WAY_MAP = 'rs:secret_way_map';
export const CLIMBING_BOOTS = 'rs:climbing_boots';
export const SPIKED_BOOTS = 'rs:spiked_boots';
export const CERTIFICATE = 'rs:certificate:3114';
export const IRON_BAR = 'rs:iron_bar';
export const STEEL_CLAWS = 'rs:steel_claws';

export const carries = (player: Player, key: string, amount = 1): boolean => player.inventory.amount(gameId(key)) >= amount;
/** ~obj_gettotal: on them, worn or in the bank. */
export const owns = (player: Player, key: string): boolean =>
    player.inventory.has(key) || player.bank.has(key) || player.isItemEquipped(key);

/** Drawn at 250, as the script has it for each of its boxes; the taller of them lower, the map and the combination by half as much. */
export const IN_BOX = { scale: 250 } as const;
export const LOW_IN_BOX = { scale: 250, y: 32 } as const;
export const HALF_LOW_IN_BOX = { scale: 250, y: 16 } as const;
