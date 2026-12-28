import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Horror from the Deep, from Lost City 289 (quest_horror), held against Jagex's manual (1731), tip.it's guide of September 2006 and OSRS's
 * transcript. What rests on which: plans/server/review/quest-horror-from-the-deep.md.
 *
 * The stage is Jagex's varbit 34, the first eleven bits of varp 351; what the player has mended, unlocked and put into the wall are its bits
 * from 11 on, one each. The quest's metadata has them by name.
 */
export const QUEST_ID = 'rs:horror_from_the_deep';
const VARP = 351;

export const Stage = {
    notStarted: 0,
    started: 1,
    /** Let in at the lighthouse's door. */
    entered: 2,
    /** Larrissa, within, has asked for the light to be mended. */
    fixing: 3,
    repaired: 4,
    /** The young dagannoth is dead, and its mother is about. */
    beatenYoung: 5,
} as const;
const COMPLETE = 10;

/** In the order of their bits, of which the first is bit 12. */
const DONE = [
    'westPlank',
    'eastPlank',
    'hasHadKey',
    'doorUnlocked',
    'fire',
    'water',
    'earth',
    'air',
    'sword',
    'arrow',
    'tar',
    'glass',
    'light',
] as const;
export type Done = (typeof DONE)[number];
const FIRST_BIT = 12;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isComplete = (player: Player): boolean => stageOf(player) === COMPLETE;
/** Never back. */
export const reaches = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};

export const hasDone = (player: Player, ...all: Done[]): boolean => {
    const { metadata } = player.getQuest(QUEST_ID);
    return all.every(each => metadata[each] === true);
};
export const does = (player: Player, what: Done): void => {
    const quest = player.getQuest(QUEST_ID);
    quest.metadata[what] = true;
    player.setQuestProgress(QUEST_ID, stageOf(player));
};
export const isBridgeMended = (player: Player): boolean => isComplete(player) || hasDone(player, 'westPlank', 'eastPlank');

export const horrorVarps: QuestVarps = ({ complete, progress, metadata }) => [
    {
        varp: VARP,
        value: DONE.reduce(
            (value, what, bit) => value | (metadata?.[what] === true ? 1 << (FIRST_BIT + bit) : 0),
            complete ? COMPLETE : Number(progress),
        ),
    },
];

export interface HorrorState {
    /** The prayer books they have been given, by god, and which of its pages each has. */
    books?: Partial<Record<string, number[]>>;
}
export const stateOf = (player: Player): HorrorState => player.getQuest(QUEST_ID).metadata;
export const update = (player: Player, changes: HorrorState): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
};

/** In the pack or in the bank. */
export const owns = (player: Player, key: string): boolean => player.inventory.has(key) || player.bank.has(key);
/** Or worn. */
export const ownsAnywhere = (player: Player, key: string): boolean => owns(player, key) || player.equipment.has(key);
export const KEY = 'rs:lighthouse_key';
