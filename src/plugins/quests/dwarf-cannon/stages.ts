import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { PlayerQuest, QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Dwarf Cannon as Jagex reworked it on 13 June 2006, which is the one our cache has. What must be so, line by line, and whose word each is:
 * plans/server/review/dwarf-cannon-should-be-so.md.
 *
 * The words are Old School's transcript, which RuneScape's own has almost to the letter. Lost City 377 is of the month before, and is followed only
 * where the rework left things alone.
 *
 * UNVERIFIED (CQ-122): that October 2006 had each word as August 2007 did; the faces and the ticks. A film of the quest from 2006 or 2007 would
 * settle them.
 */
export const QUEST_ID = 'rs:dwarf_cannon';

/**
 * Varp 0. Our cache reads two of its values: the remains lie on the tower at 3 alone, and the cannon is whole from 8 on. The others are the pages of
 * the journal in their order, which fill the numbers without a gap.
 */
export const Stage = {
    notStarted: 0,
    fixesRailings: 1,
    checksTower: 2,
    /** Has climbed to the tower's top, where the remains lie from now on. */
    hasBeenUp: 3,
    seeksBase: 4,
    seeksLollk: 5,
    freedLollk: 6,
    hasToolkit: 7,
    mendedCannon: 8,
    seeksNulodion: 9,
    hasNotes: 10,
} as const;
export const COMPLETE = 11;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
/** From one stage to another, for whoever stands at the one; nothing for anybody else. */
export const goesFrom = (player: Player, from: number, to: number): void => {
    if (stageOf(player) === from) {
        player.setQuestProgress(QUEST_ID, to);
    }
};

/** The six broken railings, each an object of its own that is whole once the player has mended it. */
export const RAILINGS = [15590, 15591, 15592, 15593, 15594, 15595] as const;
type QuestSoFar = Pick<PlayerQuest, 'complete' | 'progress' | 'metadata'>;
const mended = (player: Player): number[] => (player.getQuest(QUEST_ID).metadata.railings as number[] | undefined) ?? [];
const isWhole = ({ complete, progress, metadata }: QuestSoFar, railing: number): boolean =>
    complete || Number(progress) >= Stage.checksTower || ((metadata.railings as number[] | undefined) ?? []).includes(railing);
export const isMended = (player: Player, railing: number): boolean => isWhole(player.getQuest(QUEST_ID), railing);
export const mends = (player: Player, railing: number): void => {
    player.getQuest(QUEST_ID).metadata.railings = [...new Set([...mended(player), railing])];
    player.sendQuestVarps(QUEST_ID);
};
export const allAreMended = (player: Player): boolean => RAILINGS.every(railing => isMended(player, railing));

/** What the window of the cannon shows: the tool in hand, and what has been done to the works. */
export interface Works {
    tool: number | null;
    safetyIsOn: boolean;
    springIsSet: boolean;
}
const works = new WeakMap<Player, Works>();
/** As the window opens the safety is on: every movement begins where one before it ends, and 3196 has the lever so (rune-js-cutscenes, measured). */
const UNTOUCHED: Works = { tool: null, safetyIsOn: true, springIsSet: false };
export const worksOf = (player: Player): Works => works.get(player) ?? UNTOUCHED;
export const setWorks = (player: Player, changes: Partial<Works> | null): void => {
    works.set(player, changes ? { ...worksOf(player), ...changes } : UNTOUCHED);
    player.sendQuestVarps(QUEST_ID);
};

/** Jagex's mcannonmulti_tool1 to 3, mcannon_safety_on, mcannon_spring_set, and mcannon_railing1_fixed to 6. */
const Varbit = { tools: [2235, 2236, 2237], safety: 2238, spring: 2239, railings: [2240, 2241, 2242, 2243, 2244, 2245] } as const;
export const cannonVarps: QuestVarps = (quest, player) => {
    const { tool, safetyIsOn, springIsSet } = worksOf(player);
    return [
        { varp: 0, value: quest.complete ? COMPLETE : Number(quest.progress) },
        ...Varbit.tools.map((varbit, nth) => ({ varbit, value: tool === nth ? 1 : 0 })),
        { varbit: Varbit.safety, value: safetyIsOn ? 1 : 0 },
        { varbit: Varbit.spring, value: springIsSet ? 1 : 0 },
        ...Varbit.railings.map((varbit, nth) => ({ varbit, value: isWhole(quest, RAILINGS[nth]) ? 1 : 0 })),
    ];
};

export const RAILING = 'rs:railing';
export const RAILINGS_NEEDED = RAILINGS.length;
export const HAMMER = 'rs:hammer';
export const REMAINS = 'rs:dwarf_remains';
export const TOOLKIT = 'rs:toolkit';
export const NOTES = 'rs:nulodion_s_notes';
export const MOULD = 'rs:ammo_mould';

export const LAWGOF = 'rs:captain_lawgof';
export const LOLLK = 'rs:lollk';
export const NULODION = 'rs:nulodion';
