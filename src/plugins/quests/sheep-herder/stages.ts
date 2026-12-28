import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Sheep Herder, from Lost City 377 (quest_sheepherder, whole). What must be so, line by line: plans/server/review/quest-sheep-herder.md.
 *
 * UNVERIFIED (MF-194): the words and faces, how far a prod moves a sheep, the leap into the pen, the ticks and sounds, and the journal but for
 * its first page. No recording has any of it and no film of it is here. The film U9x68nXBPuQ (Jagex's restored August 2007 game) would settle
 * nearly all.
 *
 * Stages are varp 60. Varp 61 holds three bits for each sheep, from its second bit on.
 */
export const QUEST_ID = 'rs:sheep_herder';
const VARP = 60;
const SHEEP_VARP = 61;
const COMPLETE = 3;

export const Stage = {
    notStarted: 0,
    needsSuit: 1,
    herdsSheep: 2,
} as const;

/** How far one of each kind has come: the three bits. One fed goes back to penned with the next that leaps in. */
export const Sheep = { roams: 0, penned: 1, fed: 2, burnt: 6 } as const;

/** The four kinds, in the order of their bits: as the map has them, as they are seen, what is left of them, and their place in the pen. */
export const FLOCKS = [
    { sheep: 'rs:unnamed_292', seenAs: 'rs:sick_looking_sheep_1', bones: 'rs:sheep_bones_1', pen: [2596, 3362] },
    { sheep: 'rs:unnamed_293', seenAs: 'rs:sick_looking_sheep_2', bones: 'rs:sheep_bones_2', pen: [2597, 3363] },
    { sheep: 'rs:unnamed_294', seenAs: 'rs:sick_looking_sheep_3', bones: 'rs:sheep_bones_3', pen: [2597, 3360] },
    { sheep: 'rs:unnamed_295', seenAs: 'rs:sick_looking_sheep_4', bones: 'rs:sheep_bones_4', pen: [2596, 3359] },
] as const;
export type Flock = (typeof FLOCKS)[number];

const sheepOf = (metadata: Record<string, unknown>): number[] => (metadata.sheep as number[] | undefined) ?? FLOCKS.map(() => Sheep.roams);

export const stateOfSheep = (player: Player, flock: Flock): number => sheepOf(player.getQuest(QUEST_ID).metadata)[FLOCKS.indexOf(flock)];
/** Notes how far their sheep of this kind has come. */
export const setSheep = (player: Player, flock: Flock, state: number): void => {
    const { metadata } = player.getQuest(QUEST_ID);
    metadata.sheep = sheepOf(metadata).map((was, kind) => (kind === FLOCKS.indexOf(flock) ? state : was));
    player.sendQuestVarps(QUEST_ID);
};
export const allAreBurnt = (player: Player): boolean => FLOCKS.every(flock => stateOfSheep(player, flock) === Sheep.burnt);

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

const FIRST_BIT = 1;
const BITS = 3;
export const herderVarps: QuestVarps = quest => [
    { varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) },
    { varp: SHEEP_VARP, value: sheepOf(quest.metadata).reduce((all, state, kind) => all | (state << (FIRST_BIT + BITS * kind)), 0) },
];

export const CATTLEPROD = 'rs:cattleprod';
export const FEED = 'rs:sheep_feed';
export const JACKET = 'rs:plague_jacket';
export const TROUSERS = 'rs:plague_trousers';

export const wearsSuit = (player: Player): boolean => player.isItemEquipped(JACKET) && player.isItemEquipped(TROUSERS);
