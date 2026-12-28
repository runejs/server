import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Big Chompy Bird Hunting, from Lost City 377 (quest_chompybird), held against both games' transcripts, tip.it's guide of July 2006 and Jagex's manual (1787, 2554).
 * What rests on which, and what has no source: plans/server/review/quest-big-chompy-bird-hunting.md.
 */
export const QUEST_ID = 'rs:big_chompy_bird_hunting';
const VARP = 293;

/** %chompybird, by its names in quest_chompybird.constant. */
export const Stage = {
    notStarted: 0,
    started: 5,
    gaveArrows: 10,
    /** Told that the children play with toads and a blower: from here on the chest may be opened. */
    heardOfToads: 15,
    movedRock: 20,
    /** Has shown Rantz a toad, and been shown where to lay one. */
    knowsClearing: 25,
    laidToad: 30,
    birdHasEaten: 35,
    rantzHasMissed: 40,
    hasBow: 45,
    hasShotOne: 50,
    /** Knows what Rantz would have on his bird, and may ask the children. */
    isToCook: 55,
    hasCooked: 60,
} as const;
const COMPLETE = 65;

/** What each of the three may want on their bird; which, it is by chance and stays so. */
export const WISHES = {
    rantz: ['potato', 'onion'],
    bugs: ['equa_leaves', 'cabbage'],
    fycie: ['tomato', 'doogle_leaves'],
} as const;
export type Ogre = keyof typeof WISHES;
export type Wish<Whose extends Ogre = Ogre> = (typeof WISHES)[Whose][number];

export interface HuntState {
    /** Has once made ogre arrows with their own hands. */
    hasMadeArrows?: boolean;
    hasBoughtFeathers?: boolean;
    hasBoughtTools?: boolean;
    wishes?: { [Whose in Ogre]?: Wish<Whose> };
    /** Notches on the bow, since the quest was done. */
    kills?: number;
}
export const stateOf = (player: Player): HuntState => player.getQuest(QUEST_ID).metadata;
export const update = (player: Player, changes: HuntState): void => {
    Object.assign(stateOf(player), changes);
};

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
export const isUnderWay = (player: Player): boolean => stageOf(player) > Stage.notStarted && !isDone(player);

/** From one stage to the next, and from no other: whatever comes late or twice changes nothing. */
export const goesFrom = (player: Player, from: number | readonly number[], to: number): boolean => {
    if (![from].flat().includes(stageOf(player))) {
        return false;
    }
    player.setQuestProgress(QUEST_ID, to);
    return true;
};

/**
 * The stage alone. UNVERIFIED (MT-90): what else the client knew. Varp 294 is Lost City's for the wishes and the kills, but the 435 has nine varbits on it that the
 * 377 had not, with no name and nothing of the cache's that changes by them: so it is not sent.
 */
export const chompyVarps: QuestVarps = ({ complete, progress }) => [{ varp: VARP, value: complete ? COMPLETE : Number(progress) }];

export const owns = (player: Player, key: string): boolean => player.hasItemOnPerson(key) || player.bank.has(key);
