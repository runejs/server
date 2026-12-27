import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/**
 * Nature Spirit, from Lost City 377 (quest_druidspirit, and Drezel in area_mausoleum), with what recordings and a film of the swamp after the
 * quest say of the bloom, the pouch and the ghasts. What must be so, line by line: plans/server/review/nature-should-be-so.md.
 *
 * UNVERIFIED (CQ-113): all its talk and its set pieces. No film and no recording has the quest itself. Either would settle it.
 *
 * Stages are Lost City's %druidspirit, varp 307.
 */
export const QUEST_ID = 'rs:nature_spirit';

export const Stage = {
    notStarted: 0,
    started: 5,
    enteredSwamp: 10,
    /** Heard Filliman without the amulet. */
    onlyMoans: 15,
    spokeWithFilliman: 20,
    shownMirror: 25,
    givenJournal: 30,
    hasSpell: 35,
    blessed: 40,
    castSpell: 45,
    pickedFungus: 50,
    shownFungus: 55,
    /** The spell on the three stones has worked. */
    stonesWorked: 60,
    enteredGrotto: 65,
    /** Filliman is the Nature Spirit. */
    transformed: 70,
    sickleBlessed: 75,
    castSickle: 80,
    pickedWithSickle: 85,
    filledPouch: 90,
    killedOne: 95,
    killedTwo: 100,
    killedThree: 105,
} as const;

const COMPLETE = 110;
export const ONE_GHAST = 5;

/** What is kept of a player besides. */
interface SpiritState {
    onNatureStone: boolean;
    onSpiritStone: boolean;
}
const AT_FIRST: SpiritState = { onNatureStone: false, onSpiritStone: false };

export const stateOf = (player: Player): SpiritState => ({ ...AT_FIRST, ...player.getQuest(QUEST_ID).metadata });
export const update = (player: Player, changes: Partial<SpiritState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const spiritVarps: QuestVarps = quest => {
    const { onNatureStone, onSpiritStone } = { ...AT_FIRST, ...quest.metadata };
    return [
        { varp: 307, value: quest.complete ? COMPLETE : Number(quest.progress) },
        { varp: 308, value: (onNatureStone ? 1 : 0) | (onSpiritStone ? 2 : 0) },
    ];
};

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
/** From one stage on to the next, for whoever stands at the one; nothing for anybody else. */
export const stepsOn = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};
/** On to a stage, for whoever is not so far yet. */
export const reach = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const FILLIMAN = 'rs:filliman_tarlock';
export const NATURE_SPIRIT = 'rs:nature_spirit';
export const MIRROR = 'rs:mirror';
export const JOURNAL = 'rs:journal';
export const SPELL = 'rs:druidic_spell';
export const USED_SPELL = 'rs:a_used_spell';
export const FUNGUS = 'rs:mort_myre_fungi';
export const STEM = 'rs:mort_myre_stem';
export const PEAR = 'rs:mort_myre_pear';
export const SICKLE = 'rs:silver_sickle';
export const BLESSED_SICKLE = 'rs:silver_sickle_b';
export const EMPTY_POUCH = 'rs:druid_pouch';
export const FILLED_POUCH = 'rs:druid_pouch:2958';
const GHOSTSPEAK = 'rs:ghostspeak_amulet';

/** Whether a ghost's talk is more than moaning to the player. */
export const understandsGhosts = (player: Player): boolean => player.isItemEquipped(GHOSTSPEAK);

/** Where Filliman stands, between his three stones. */
export const FILLIMAN_AT = new Position(3440, 3336, 0);
/** The swamp's own square and the one north of it (inzone 0_53_52 to 0_54_53). */
export const isInSwamp = ({ x, y }: Position): boolean => x >= 3392 && x < 3520 && y >= 3328 && y < 3456;
