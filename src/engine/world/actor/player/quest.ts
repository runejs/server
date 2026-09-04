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

    public constructor(options: {
        id: string;
        questTabId: number;
        name: string;
        points: number;
        journalHandler: QuestJournalHandler;
        onComplete: QuestCompletion;
    }) {
        this.id = options.id;
        this.questTabId = options.questTabId;
        this.name = options.name;
        this.points = options.points;
        this.journalHandler = options.journalHandler;
        this.onComplete = options.onComplete;
    }
}
