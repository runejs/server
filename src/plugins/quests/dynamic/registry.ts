import { findItem, npcMap } from '@engine/config/config-handler';
import { findBoss } from '../../bosses/boss-registry';
import { logger } from '@runejs/common';
import { type DynamicQuest, dynamicQuestRoot, readQuestDirectories } from './store';
import { type QuestCatalog, validateQuest } from './validate';

/** The game's configs as the validator sees them. */
export const configCatalog: QuestCatalog = {
    bossExists: id => !!findBoss(id),
    npcExists: key => !!npcMap[key] || !!npcMap[`${key}:0`],
    itemExists: key => {
        try {
            return !!findItem(key);
        } catch {
            return false;
        }
    },
};

export interface LoadedQuest {
    quest: DynamicQuest;
    /** The quest's directory, where merged beats are written. */
    directory: string;
}

/**
 * Reads and validates every dynamic quest. A quest with a schema problem or a validation error is left out, with
 * every problem logged; warnings are logged and the quest loads.
 */
export const loadDynamicQuests = (root: string = dynamicQuestRoot(), catalog: QuestCatalog = configCatalog): LoadedQuest[] => {
    const quests: LoadedQuest[] = [];
    for (const loaded of readQuestDirectories(root)) {
        if (!loaded.quest) {
            logger.error(`[dynamic quests] ${loaded.directory} was not loaded:\n  ${loaded.problems.join('\n  ')}`);
            continue;
        }

        const findings = validateQuest(loaded.quest, catalog);
        const errors = findings.filter(finding => finding.severity === 'error');
        for (const finding of findings.filter(finding => finding.severity === 'warning')) {
            logger.warn(`[dynamic quests] ${loaded.quest.id} ${finding.where}: ${finding.message}`);
        }

        if (errors.length > 0) {
            logger.error(
                `[dynamic quests] ${loaded.quest.id} was not loaded:\n  ${errors.map(e => `${e.where}: ${e.message}`).join('\n  ')}`,
            );
            continue;
        }

        quests.push({ quest: loaded.quest, directory: loaded.directory });
    }

    return quests;
};
