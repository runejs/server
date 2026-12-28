import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Murder Mystery, from Lost City 377 (quest_murder), whose quest is that of our cache: Jagex remade it on 24 July 2007, and mostly its looks. What must
 * be so, line by line: plans/server/review/quest-murder-mystery.md.
 *
 * UNVERIFIED (MT-89): no recording has it and no film is here. One from before that day would settle the faces, the ticks and the jingle.
 *
 * Its stage is varp 192. Who did it, Jagex's varp 195, is not sent: nothing in the client looks at it, and it would tell whoever reads it.
 */
export const QUEST_ID = 'rs:murder_mystery';
export const GUARD = 'rs:guard:812';

export const Stage = { notStarted: 0, started: 1 } as const;
const COMPLETE = 2;

export const stageOf = (player: Player): number => {
    const progress = questProgressOf(player, QUEST_ID);
    return progress === 'complete' ? COMPLETE : Number(progress);
};
export const isUnderWay = (player: Player): boolean => stageOf(player) === Stage.started;
export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

export const murderVarps: QuestVarps = quest => [{ varp: 192, value: quest.complete ? COMPLETE : Number(quest.progress) }];

export type Suspect = 'anna' | 'bob' | 'carol' | 'david' | 'elizabeth' | 'frank';

export const THREAD = { red: 'rs:criminal_s_thread', green: 'rs:criminal_s_thread:1809', blue: 'rs:criminal_s_thread:1810' } as const;

interface Traces {
    name: string;
    /** Of what their clothes are, and the thread on the window if it was them. */
    thread: keyof typeof THREAD;
    /** What they said they used the poison on. */
    lie: string;
    their: 'his' | 'her';
    them: 'him' | 'her';
}
const [HE, SHE] = [{ their: 'his', them: 'him' } as const, { their: 'her', them: 'her' } as const];

export const SUSPECTS: Record<Suspect, Traces> = {
    anna: { name: 'Anna', thread: 'green', lie: 'compost heap', ...SHE },
    bob: { name: 'Bob', thread: 'red', lie: 'beehive', ...HE },
    carol: { name: 'Carol', thread: 'red', lie: 'drain', ...SHE },
    david: { name: 'David', thread: 'green', lie: 'spiders nest', ...HE },
    elizabeth: { name: 'Elizabeth', thread: 'blue', lie: 'fountain', ...SHE },
    frank: { name: 'Frank', thread: 'blue', lie: 'Sinclair Crest', ...HE },
};
const NAMES = Object.keys(SUSPECTS) as Suspect[];

/** How far one has come with the poison: each step only after the one before it. */
export const Poison = { unknown: 0, sold: 1, liedAbout: 2, disproved: 3 } as const;

interface Case {
    murderer?: Suspect;
    poison?: number;
    foundThread?: boolean;
    matchedPrints?: boolean;
}
const caseOf = (player: Player): Case => player.getQuest(QUEST_ID).metadata as Case;

/** The quest is begun and the murderer drawn in one step: nobody has the one without the other. */
export const begins = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted) {
        caseOf(player).murderer = NAMES[randomBetween(0, NAMES.length - 1)];
        player.setQuestProgress(QUEST_ID, Stage.started);
    }
};
export const murdererOf = (player: Player): Suspect => caseOf(player).murderer ?? 'anna';
export const isMurderer = (player: Player, suspect: Suspect): boolean => isUnderWay(player) && murdererOf(player) === suspect;

export const poisonOf = (player: Player): number => caseOf(player).poison ?? Poison.unknown;
/** One step on, from the step before it alone. Lost City sets it back when the salesman is asked again, and so undoes one's proof. */
export const learnsOfPoison = (player: Player, step: number): void => {
    if (poisonOf(player) === step - 1) {
        caseOf(player).poison = step;
    }
};

export const hasFoundThread = (player: Player): boolean => caseOf(player).foundThread === true;
export const findsThread = (player: Player): void => {
    caseOf(player).foundThread = true;
};
export const hasMatchedPrints = (player: Player): boolean => caseOf(player).matchedPrints === true;
export const matchesPrints = (player: Player): void => {
    caseOf(player).matchedPrints = true;
};
/** Nothing is kept of a case that is closed. */
export const closesCase = (player: Player): void => {
    const kept = caseOf(player);
    delete kept.murderer;
    delete kept.poison;
    delete kept.foundThread;
    delete kept.matchedPrints;
};

/** Whether the player has one, in the pack, the bank or worn. */
export const owns = (player: Player, itemKey: string): boolean => player.hasItemOnPerson(itemKey) || player.bank.has(itemKey);
