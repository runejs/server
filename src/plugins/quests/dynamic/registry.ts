import { dynamicItems, findItem, npcMap } from '@engine/config/config-handler';
import { declarationProblems } from '@engine/config/dynamic-items';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { filestore } from '@server/game/game-server';
import { findBoss } from '../../bosses/boss-registry';
import type { World } from './schema';
import { type DynamicQuest, dynamicQuestRoot, readQuestDirectories } from './store';
import { type QuestCatalog, validateQuest, validateWorld } from './validate';

/** The game's configs as the validator sees them. */
export const configCatalog: QuestCatalog = {
    bossExists: id => !!findBoss(id),
    // Only checkable with a world loaded; the offline validate command has none and takes planted objects on trust.
    objectAt: (objectId, at, option) => {
        if (!activeWorld) {
            return true;
        }
        const position = new Position(at.x, at.y, at.level);
        const object = activeWorld.chunkManager.getChunkForWorldPosition(position).getFilestoreLandscapeObject(objectId, position);
        const options = filestore.configStore.objectStore.getObject(objectId)?.options ?? [];
        return !!object && options.some(candidate => candidate?.toLowerCase() === option.toLowerCase());
    },
    standable: at => {
        if (!activeWorld) {
            return true;
        }
        const position = new Position(at.x, at.y, at.level);
        if (activeWorld.chunkManager.getTile(position)?.blocked) {
            return false;
        }
        const collision = activeWorld.chunkManager.getChunkForWorldPosition(position).collisionMap;
        // Blocked floor, a solid object, or the edge of the map.
        return ((collision.adjacency[at.x - collision.insetX]?.[at.y - collision.insetY] ?? 0) & 0x1280100) === 0;
    },
    npcExists: key => !!npcMap[key] || !!npcMap[`${key}:0`],
    itemExists: key => {
        try {
            return !!findItem(key);
        } catch {
            return false;
        }
    },
    // The running server knows which items are already declared; the offline validator checks only the declaration.
    itemProblems: declaration => dynamicItems?.problems(declaration) ?? declarationProblems(declaration, findItem(declaration.clone)),
};

export interface LoadedQuest {
    quest: DynamicQuest;
    /** The quest's directory, where merged beats are written. */
    directory: string;
    /** Where the quest listens: `world.json`. */
    world: World;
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

        const findings = [...validateQuest(loaded.quest, catalog), ...validateWorld(loaded.world, loaded.quest, catalog)];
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

        quests.push({ quest: loaded.quest, directory: loaded.directory, world: loaded.world });
    }

    return quests;
};
