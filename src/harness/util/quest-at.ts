import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/** Puts a player at a stage of a quest, or at its end, without its scroll and what it gives. */
export const questAt = (player: Player, questId: string, progress: QuestKey, metadata: Record<string, unknown> = {}): void => {
    const quest = player.getQuest(questId);
    Object.keys(quest.metadata).forEach(key => delete quest.metadata[key]);
    Object.assign(quest.metadata, metadata);
    Object.assign(quest, { progress, complete: progress === 'complete' });
    player.sendQuestVarps(questId);
};
