import { gameId } from '@engine/config/item-keys';
import type { PlayerQuest, QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Demon Slayer as reworked on 29 August 2006: Gypsy Aris's fortune and her vision of Wally, Sir Prysin's three keys
 * (Captain Rovin's, Wizard Traiborn's for 25 bones, and Prysin's own down the palace kitchen drain), Silverlight from
 * its case, and Delrith summoned at the stone circle south of Varrock (the set pieces in ./set-pieces).
 *
 * Stages are 2004scape's `demonstart` varp (quest_demon/configs/demon.constant), which the rework did not change:
 * 2009scape's 10/20/30 are the same steps, and its Traiborn keeps the bones as a flag where 2004scape counts them in
 * the varp, one stage a bone, 3 to 28. 2004scape's ^demon_complete is the quest's `complete` here.
 */
export const QUEST_ID = 'rs:demon_slayer';

export const Stage = {
    notStarted: 0,
    /** Aris told the player's fortune and showed them Wally's fight. */
    talkedAris: 1,
    /** Sir Prysin told of the three keys. */
    keyHunt: 2,
    /** Traiborn wants 25 bones: each one handed in is one stage more. */
    findBones: 3,
    /** All 25 bones in, and Traiborn's key handed over. */
    gotTraibornKey: 28,
    /** Sir Prysin handed over Silverlight. */
    silverlight: 29,
} as const;

/** Traiborn's price for his ritual. */
export const BONES_NEEDED = Stage.gotTraibornKey - Stage.findBones;

export const ARIS = 'rs:gypsy_aris';
export const PRYSIN = 'rs:sir_prysin';
/** Sir Prysin as he holds Silverlight out to the player (2009scape's transform during the hand-over). */
export const PRYSIN_PRESENTING = 'rs:sir_prysin:4657';
export const ROVIN = 'rs:captain_rovin';
export const TRAIBORN = 'rs:traiborn';

export const SILVERLIGHT = 'rs:silverlight';
/**
 * The three keys, by their 435 models: the rusty key in the sewer (loc 17429) is drawn with 2401's model 17471, so
 * 2401 is Prysin's; 2009scape has 2400 Rovin's and 2399 Traiborn's, as 2004scape's silverlight_key_1..3 are.
 */
export const TRAIBORN_KEY = 'rs:silverlight_key';
export const ROVIN_KEY = 'rs:silverlight_key:2400';
export const PRYSIN_KEY = 'rs:silverlight_key:2401';
export const BONES = ['rs:bones', 'rs:bones:2530'];
export const COINS = 'rs:coins';
/** What holds the water for the drain, and what is left of it: a bucket or a jug (tip.it's guide of 3 September 2006). */
export const DRAIN_WATER: Record<string, string> = { 'rs:bucket_of_water': 'rs:bucket', 'rs:jug_of_water': 'rs:jug' };

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** Between Prysin's naming the keys and his handing over Silverlight. */
export const huntingKeys = (stage: number | 'complete'): boolean =>
    stage !== 'complete' && stage >= Stage.keyHunt && stage < Stage.silverlight;

/** Bones Traiborn still wants, at a stage of the bone hunt. */
export const bonesStillNeeded = (stage: number): number => Stage.gotTraibornKey - stage;

/**
 * What a hand-over of bones comes to: how many Traiborn takes of those offered (no more than he still needs) and the
 * stage after.
 */
export const handOverBones = (stage: number, offered: number): { taken: number; stage: number } => {
    const taken = Math.min(offered, bonesStillNeeded(stage));
    return { taken, stage: stage + taken };
};

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

/** Carried or banked, as 2004scape's inv_total(inv) and inv_total(bank) together. */
export const owns = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.bank.has(itemKey);

/** Silverlight carried, worn or banked. */
/** Silverlight as Prysin gives it, stained black, and as what Agrith-Naar's blood has made of it (Shadow of the Storm). */
const ITS_FORMS = [SILVERLIGHT, 'rs:silverlight:6745', 'rs:darklight'];
export const ownsSilverlight = (player: Player): boolean =>
    ITS_FORMS.some(itemKey => owns(player, itemKey) || player.isItemEquipped(itemKey));
/**
 * The bright one, carried, worn or banked: the only one Delrith's fight begins for.
 *
 * UNVERIFIED (CW-132): that Prysin counts no other before Delrith is beaten. The mushrooms of Uzer stain it for anybody, and no source has a black
 * one at the stone circle or in his talk. By Old School's Father Reen, who hands a bright one to whoever has but a black (its page of Silverlight).
 * A film or recording of somebody with a black one alone, before Delrith, at either would settle it.
 */
export const ownsBrightSilverlight = (player: Player): boolean => owns(player, SILVERLIGHT) || player.isItemEquipped(SILVERLIGHT);

/** The sword Prysin has back when its owner has lost it, and what he asks for it. */
export interface LostSword {
    itemKey: string;
    name: string;
    price: number;
}
/** 2004scape's price for another Silverlight, after the quest. */
const LOST_SILVERLIGHT: LostSword = { itemKey: SILVERLIGHT, name: 'Silverlight', price: 500 };
let otherSword: (player: Player) => LostSword | null = () => null;
/** For a quest that makes another sword of it. */
export const setLostSword = (rule: typeof otherSword): void => void (otherSword = rule);
export const lostSwordOf = (player: Player): LostSword => otherSword(player) ?? LOST_SILVERLIGHT;

/**
 * Prysin's key in the drain: varbit 2568 (varp 222, bits 21-22), which both the drain outside the palace kitchen
 * (multiloc 2843: 17424 with the key, 17423 without) and the sewer under it (multiloc 17431: 17430 mud, 17429 the
 * rusty key in the mud) read. 0 the key is in the drain, 1 washed into the sewer, 2 taken. The values are 2009scape's
 * (its DSlayerDrainPlugin and DemonSlayerPlugin set varp 222 to them).
 */
export const DRAIN_KEY_VARBIT = 2568;
export const DrainKey = { inDrain: 0, inSewer: 1, taken: 2 } as const;

/** Silverlight's case in Prysin's room: varbit 2567 (multiloc 17428), 0 the sword in it, 1 empty. */
export const SWORD_CASE_VARBIT = 2567;

const reachedSilverlight = (quest: PlayerQuest): boolean =>
    quest.complete || (typeof quest.progress === 'number' && quest.progress >= Stage.silverlight);

/** Where the player sees Prysin's key: kept in the drain until washed down, gone once picked up. */
export const drainKeyOf = (quest: PlayerQuest, player: Player): number => {
    if (reachedSilverlight(quest) || owns(player, PRYSIN_KEY)) {
        return DrainKey.taken;
    }
    return quest.metadata.keyWashed === true ? DrainKey.inSewer : DrainKey.inDrain;
};

/**
 * Delrith's summoning, which plays once (OSRS recording 1843, varp 222): varbit 2569 goes up as it ends, and the stone table
 * (multiloc 17454) is broken for the player from then on, until he is banished; varbit 2572 counts the dark wizards the
 * player has killed in the fight, who stay dead ("do not respawn in the instance", the OSRS wiki).
 */
export const SUMMONING_SEEN_VARBIT = 2569;
export const WIZARDS_KILLED_VARBIT = 2572;

export const summoningSeen = (quest: PlayerQuest): boolean => quest.metadata.summoningSeen === true;

export const wizardsKilled = (quest: PlayerQuest): string[] =>
    Array.isArray(quest.metadata.wizardsKilled) ? (quest.metadata.wizardsKilled as string[]) : [];

export const setSummoningSeen = (player: Player, seen: boolean): void => {
    const { metadata } = player.getQuest(QUEST_ID);
    if (seen) {
        metadata.summoningSeen = true;
    } else {
        delete metadata.summoningSeen;
    }
    player.sendQuestVarps(QUEST_ID);
};

export const wizardKilled = (player: Player, wizard: string): void => {
    const quest = player.getQuest(QUEST_ID);
    if (!wizardsKilled(quest).includes(wizard)) {
        quest.metadata.wizardsKilled = [...wizardsKilled(quest), wizard];
        player.sendQuestVarps(QUEST_ID);
    }
};

export const demonSlayerVarps: QuestVarps = (quest, player) => [
    { varbit: DRAIN_KEY_VARBIT, value: drainKeyOf(quest, player) },
    { varbit: SWORD_CASE_VARBIT, value: reachedSilverlight(quest) ? 1 : 0 },
    { varbit: SUMMONING_SEEN_VARBIT, value: summoningSeen(quest) ? 1 : 0 },
    { varbit: WIZARDS_KILLED_VARBIT, value: wizardsKilled(quest).length },
];
