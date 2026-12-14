import type { PlayerQuest, QuestCompletion, QuestJournalHandler } from '@engine/config/quest-config';

/**
 * The quest points a player has earned: one entry per completed quest, worth what its definition says. Quests the
 * loaded plugins no longer know about count for nothing rather than failing.
 */
export const questPointsFor = (quests: PlayerQuest[], definitions: { [questId: string]: Pick<Quest, 'points'> | undefined }): number =>
    quests.filter(quest => quest.complete).reduce((points, quest) => points + (definitions[quest.questId]?.points ?? 0), 0);

export class Quest {
    public id: string;
    public questTabId: number;
    public name: string;
    public points: number;
    public journalHandler: QuestJournalHandler;
    public onComplete;
    /**
     * What the quest's line in the quest tab says, for a quest that borrows the line of another (the cache's text
     * is that quest's name). Absent, the cache's text stands. The player re-sends it on login and whenever the
     * quest tab is put back after another interface held its place, since the client then reloads the line from
     * the cache. The line's hover and menu label stay the cache's: no packet changes a widget's option.
     */
    public questTabText?: string;

    public constructor(options: {
        id: string;
        questTabId: number;
        name: string;
        points: number;
        journalHandler: QuestJournalHandler;
        onComplete: QuestCompletion;
        questTabText?: string;
    }) {
        this.id = options.id;
        this.questTabId = options.questTabId;
        this.questTabText = options.questTabText;
        this.name = options.name;
        this.points = options.points;
        this.journalHandler = options.journalHandler;
        this.onComplete = options.onComplete;
    }
}
