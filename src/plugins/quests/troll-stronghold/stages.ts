import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Troll Stronghold, from Lost City 377 (quest_troll), whose talk Old School's transcript has as far as Godric's cell. What it rests on, line by
 * line: plans/server/review/quest-troll-stronghold.md. The mountain, the arena with Dad in it and the stronghold are world/trollheim's.
 */
export const QUEST_ID = 'rs:troll_stronghold';

export const Stage = {
    notStarted: 0,
    started: 10,
    beatDad: 20,
    enteredPrison: 30,
    freedGodric: 40,
} as const;
const DONE = 50;

/** Its other marks, each with the varbit our cache has for it (varp 318). */
const MARKS = {
    freedEadgar: 0,
    knowsTheBack: 1,
    enteredStronghold: 2,
    tookUpHisChallenge: 3,
    wasToldByDad: 4,
} as const;
type Mark = keyof typeof MARKS;

/** What was found out before the quest was on the server, or outside it, is kept with the player. */
export const BEAT_DAD = 'beatDad';
export const KNOWS_THE_BACK = 'openedTrollStrongholdsBackDoor';

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? DONE : Number(progress);
};
export const isDone = (player: Player): boolean => stageOf(player) === DONE;
/** On from an earlier stage to a later one, for whoever has begun it; never back. */
export const comesTo = (player: Player, stage: number): void => {
    if (stageOf(player) !== Stage.notStarted && stageOf(player) < stage) {
        player.setQuestProgress(QUEST_ID, stage);
    }
};
/** Whoever had beaten Dad already need not again: he would not fight them. */
export const begins = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted) {
        player.setQuestProgress(QUEST_ID, player.savedMetadata[BEAT_DAD] ? Stage.beatDad : Stage.started);
    }
};

export const hasMark = (player: Player, mark: Mark): boolean =>
    mark === 'knowsTheBack' ? player.savedMetadata[KNOWS_THE_BACK] === true : player.getQuest(QUEST_ID).metadata[mark] === true;
export const marks = (player: Player, mark: Mark): void => {
    if (hasMark(player, mark)) {
        return;
    }
    if (mark === 'knowsTheBack') {
        player.savedMetadata[KNOWS_THE_BACK] = true;
    } else {
        player.getQuest(QUEST_ID).metadata[mark] = true;
    }
    player.sendQuestVarps(QUEST_ID);
};

export const trollStrongholdVarps: QuestVarps = (quest, player) => [
    { varp: 317, value: quest.complete ? DONE : Number(quest.progress) },
    ...Object.entries(MARKS).map(([mark, varbit]) => ({ varbit, value: hasMark(player, mark as Mark) ? 1 : 0 })),
];

export const PRISON_KEY = 'rs:prison_key';
export const CELL_KEYS = { godric: 'rs:cell_key_1', eadgar: 'rs:cell_key_2' } as const;
export const LAW_TALISMAN = 'rs:law_talisman';
export const GODRIC = 'rs:godric';
export const EADGAR = 'rs:eadgar';
