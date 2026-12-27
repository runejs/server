import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { PlayerQuest, QuestCompletion, QuestJournalHandler, QuestKey, QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The quest points a player has earned: one entry per completed quest, worth what its definition says. Quests the
 * loaded plugins no longer know about count for nothing rather than failing.
 */
export const questPointsFor = (quests: PlayerQuest[], definitions: { [questId: string]: Pick<Quest, 'points'> | undefined }): number =>
    quests.filter(quest => quest.complete).reduce((points, quest) => points + (definitions[quest.questId]?.points ?? 0), 0);

/**
 * Whether a player has reached a stage of a quest (by default, completed it). A quest the loaded plugins do not define
 * is never reached: an unbuilt quest must not unlock what waits for it (an item, a door, a skill).
 */
export const meetsQuestRequirement = (
    quests: PlayerQuest[],
    definitions: { [questId: string]: unknown },
    questId: string,
    minimumStage: QuestKey = 'complete',
): boolean => {
    if (!definitions[questId]) {
        return false;
    }
    return questStageReached(questProgressOf({ quests }, questId), minimumStage);
};

/**
 * The journal entry for a stage: the stage's own entry, else the entry of the nearest stage below it (a quest whose
 * progress counts something up, as Sheep Shearer's balls of wool do, writes one entry for the whole run). A completed
 * quest shows only its `complete` entry. Undefined when there is nothing to show.
 */
export const journalEntryFor = (journal: QuestJournalHandler, progress: QuestKey): QuestJournalHandler[QuestKey] => {
    if (progress === 'complete') {
        return journal.complete;
    }
    if (journal[progress] !== undefined) {
        return journal[progress];
    }
    const below = Object.keys(journal)
        .map(Number)
        .filter(stage => !Number.isNaN(stage) && stage <= progress)
        .sort((a, b) => b - a);
    return below.length > 0 ? journal[below[0]] : undefined;
};

/**
 * The quest scroll's line under "Congratulations!": "You have completed the Imp Catcher Quest!", the name without a
 * "The" of its own ("the Knight's Sword Quest"), as salmoneus.net's scroll screenshots of 2006-07 show every
 * free-to-play quest's but Doric's Quest and Black Knights' Fortress, which give their own.
 */
export const questScrollTitle = (quest: Pick<Quest, 'name' | 'onComplete'>, player: Player): string => {
    const title = quest.onComplete.questCompleteWidget?.title ?? `You have completed the ${quest.name.replace(/^The /, '')} Quest!`;
    return typeof title === 'function' ? title(player) : title;
};

/** The scroll's points line: "1 Quest Point", "3 Quest Points". */
export const questScrollPoints = (quest: Pick<Quest, 'points' | 'onComplete'>): string =>
    quest.onComplete.questCompleteWidget?.pointsText ?? `${quest.points} Quest Point${quest.points === 1 ? '' : 's'}`;

export class Quest {
    public id: string;
    /**
     * The quest's line in the quest tab (a child of widget 274), which its colour, journal and points go with. A
     * miniquest has none: the 2006 tab listed quests alone, so nothing colours a line or opens a journal for it.
     */
    public questTabId?: number;
    public name: string;
    /** The title on the journal's page, for a quest that is not called there as in the list. */
    public journalTitle?: string;
    public points: number;
    public journalHandler: QuestJournalHandler;
    public onComplete: QuestCompletion;
    /**
     * What the quest's line in the quest tab says, for a quest that borrows the line of another (the cache's text
     * is that quest's name). Absent, the cache's text stands. The player re-sends it on login and whenever the
     * quest tab is put back after another interface held its place, since the client then reloads the line from
     * the cache. The line's hover and menu label stay the cache's: no packet changes a widget's option.
     */
    public questTabText?: string;
    /**
     * The varps and varbits the quest sets for the player, worked out from their progress and the quest's saved
     * metadata: the objects it shows differently to this player (a coffin open, a lever down). Sent on login and
     * after every stage change; nothing about them is saved but the quest's own state.
     */
    public varps?: QuestVarps;
    /** The stages of a miniquest, which has no journal to tell them by: what it shows at each is checked (varbits:check). */
    public stages?: readonly number[];

    public constructor(options: {
        id: string;
        questTabId?: number;
        name: string;
        journalTitle?: string;
        points: number;
        journalHandler: QuestJournalHandler;
        onComplete: QuestCompletion;
        questTabText?: string;
        varps?: QuestVarps;
        stages?: readonly number[];
    }) {
        this.id = options.id;
        this.questTabId = options.questTabId;
        this.questTabText = options.questTabText;
        this.name = options.name;
        this.journalTitle = options.journalTitle;
        this.points = options.points;
        this.journalHandler = options.journalHandler;
        this.onComplete = options.onComplete;
        this.varps = options.varps;
        this.stages = options.stages;
    }
}
