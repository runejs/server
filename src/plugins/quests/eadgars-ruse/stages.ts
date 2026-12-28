import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { ownsAny } from '@plugins/combat/core/drop-for';

/**
 * Eadgar's Ruse, from Lost City 289 (quest_eadgar; its 377 has not got it) and both games' transcripts of today, which agree in nearly every line.
 * What it rests on, moment by moment: plans/server/review/quest-eadgars-ruse.md. The storeroom's guards go their rounds in world/trollheim.
 */
export const QUEST_ID = 'rs:eadgars_ruse';
export const HERBLORE = 31;

export const Stage = {
    notStarted: 0,
    started: 10,
    metEadgar: 15,
    metBurntmeat: 20,
    metBoth: 25,
    needsParrot: 30,
    knowsThePlan: 50,
    hidParrot: 60,
    bringsThings: 70,
    needsPotion: 80,
    needsParrotBack: 85,
    hasParrotBack: 86,
    hasFakeMan: 87,
    gaveFakeMan: 90,
    unlockedStoreroom: 100,
} as const;
const DONE = 110;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? DONE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === DONE;
export const isUnderWay = (player: Player): boolean => stageOf(player) !== Stage.notStarted && !isDone(player);

/** On from an earlier stage to a later one, for whoever has begun it; never back. Whether it went on. */
export const comesTo = (player: Player, stage: number): boolean => {
    if (!isUnderWay(player) || stageOf(player) >= stage) {
        return false;
    }
    player.setQuestProgress(QUEST_ID, stage);
    return true;
};
export const begins = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted) {
        player.setQuestProgress(QUEST_ID, Stage.started);
    }
};

/** What Parroty Pete has told of his birds, whether the quest is begun or not; and what Eadgar has been brought. */
export const CHICKENS = 5;
export const GRAIN = 10;
interface Notes {
    heardOfVodka?: boolean;
    heardOfPineapple?: boolean;
    gaveLogs?: boolean;
    gaveRobe?: boolean;
    chickens?: number;
    grain?: number;
}
export const notesOf = (player: Player): Readonly<Notes> => player.getQuest(QUEST_ID).metadata as Notes;
export const notes = (player: Player, more: Notes): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, more);
    player.sendQuestVarps(QUEST_ID);
};

/**
 * Varp 336's bits: Pete's two are Lost City's; the chickens and the grain by the widths our cache has for them, three bits and four. Nobody knows
 * which of the last three (2464 to 2466) is which, and nothing in the client looks at any of them.
 */
export const eadgarsRuseVarps: QuestVarps = (quest, player) => {
    const { heardOfVodka, heardOfPineapple, chickens = 0, grain = 0 } = notesOf(player);
    return [
        { varp: 335, value: quest.complete ? DONE : Number(quest.progress) },
        { varbit: 6, value: heardOfVodka ? 1 : 0 },
        { varbit: 9, value: heardOfPineapple ? 1 : 0 },
        { varbit: 7, value: chickens },
        { varbit: 8, value: grain },
    ];
};

export const Item = {
    goutweed: 'rs:goutweed',
    thistle: 'rs:troll_thistle',
    driedThistle: 'rs:dried_thistle',
    groundThistle: 'rs:ground_thistle',
    potion: 'rs:troll_potion',
    parrot: 'rs:drunk_parrot',
    robe: 'rs:dirty_robe',
    fakeMan: 'rs:fake_man',
    key: 'rs:storeroom_key',
    alcoChunks: 'rs:alco_chunks',
} as const;

/** Held or banked: whoever has one gets no second. */
export const hasOne = (player: Player, item: string): boolean => ownsAny(player, item);

/** Those who speak and are nobody in the world, by the models Lost City gives their heads. */
export const PARROT = { key: 'parrot', name: 'Parrot', head: 3624 } as const;
export const FAKE_MAN = { key: 'fakeMan', name: 'Fake man', head: 4053 } as const;
