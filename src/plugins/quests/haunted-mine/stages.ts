import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/**
 * Haunted Mine. Lost City 289's quest_hauntedmine is the ground of it, corrected by a recording of the whole quest (OSRS 1768, ticks 4993 to
 * 6105) and by the chatbox of a film of 12 October 2006 (7Y4lFp9fcSk), which shows the fight with Treus Dayth and the end. What must be so,
 * line by line: plans/server/review/haunted-mine-should-be-so.md.
 *
 * Stages are Jagex's varp 382, which is 11 once the quest is done; the recording steps through all but 4 and 6.
 */
export const QUEST_ID = 'rs:haunted_mine';
const VARP = 382;
const COMPLETE = 11;

export const Stage = {
    notStarted: 0,
    /** The zealot has told of the mines and the salve amulet. */
    started: 1,
    /** In by one of the tunnels. */
    foundEntrance: 3,
    /** The lift's valve wants a key. */
    foundLift: 4,
    rodeLift: 5,
    /** Down the last stairs without a light. */
    foundDarkness: 6,
    broughtLight: 7,
    metDayth: 8,
    beatDayth: 9,
    /** Through the door to the crystals. */
    foundCrystals: 10,
} as const;

/** What the quest saves besides its stage: the parts of varp 383 our cache has a varbit for, by their number in it. */
const VARBITS = {
    pointsThrown: 2384,
    leverB: 2385,
    leverA: 2386,
    leverC: 2387,
    leverD: 2388,
    leverE: 2389,
    leverI: 2390,
    leverJ: 2391,
    leverK: 2392,
    /** The valve has had its key, and asks for none any more. */
    valveUnlocked: 2393,
    waterFlows: 2394,
    fungusInNearCart: 2395,
    fungusInFarCart: 2396,
    heardOfKey: 2397,
} as const;

export type MineState = Record<keyof typeof VARBITS, boolean>;

const PARTS = Object.keys(VARBITS) as (keyof MineState)[];

export const stateOf = (player: Player): MineState => {
    const { metadata } = player.getQuest(QUEST_ID);
    return Object.fromEntries(PARTS.map(part => [part, metadata[part] === true])) as MineState;
};

export const update = (player: Player, changes: Partial<MineState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

export const mineVarps: QuestVarps = quest => [
    { varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) },
    ...PARTS.map(part => ({ varbit: VARBITS[part], value: quest.metadata[part] === true ? 1 : 0 })),
];

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

/** On to a stage, for whoever is under way and not so far yet. */
export const reach = (player: Player, stage: number): void => {
    const now = stageOf(player);
    if (now >= Stage.started && now < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const ZEALOTS_KEY = 'rs:zealot_s_key';
export const GLOWING_FUNGUS = 'rs:glowing_fungus';

/** The mines of Mort Ridge: the galleries behind the tunnels, and the six maps the ladders, the lift and the stairs lead to. */
export const THE_MINE: Area[] = [
    { x: 3392, y: 9600, w: 64, h: 64 },
    { x: 2688, y: 4416, w: 128, h: 192 },
];

export const inTheMine = (position: Position): boolean => THE_MINE.some(area => areaContains(area, position));

export const CRYSTAL_KEY = 'rs:crystal_mine_key';
export const SALVE_SHARD = 'rs:salve_shard';
export const SALVE_AMULET = 'rs:salve_amulet';
